# Agent C — Multer, Temporary Disk and Ingress Resource Audit

## Phase 2D.1K.14.1.7.6.3.1 — Deliverable

### Metadata
- **Auditor**: Agent C — Multer, Temporary Disk and Ingress Resource Auditor
- **Phase**: 2D.1K.14.1.7.6.3.1 (Independent Admission-Control Closure Audit)
- **Target File**: `reports/k14_1_7_6_3_1/agent03_ingress_disk_audit.md`
- **Scope**: Multer multipart parser configuration, temporary disk lifecycle, ingress admission ordering, Docker `/tmp` tmpfs bounds, failure/cancellation cleanup, crash recovery, and 128 MB vs. 2.5 GB capacity reconciliation.
- **Audit Mandate**: Strictly read-only. Zero modifications to source code, tests, or deployment configuration.

---

## 1. Executive Summary

This audit rigorously inspects the ingress and temporary disk spooling lifecycle of Paperless under Phase 2D.1K.14.1.7.6.3.1. 
The audit verifies that application-layer ingress admission (`uploadAdmissionGate`) is correctly positioned upstream of Multer multipart stream consumption, strictly limiting active concurrent multipart parsers to $P = 50$ and holding up to $Q = 100$ requests in a zero-disk FIFO queue. 

However, a **critical, open deployment blocker** was identified in the infrastructure tier:
In `docker-compose.yml:109-110`, the application container mounts `/tmp` as a `tmpfs` volume bounded to **128 MB** (`size=128M`). Meanwhile, application limits permit 50 concurrent uploads of up to 50 MB each (10 files $\times$ 5 MB), yielding a theoretical worst-case temporary disk usage of **2.5 GB**. 
Under peak load, as few as **3 simultaneous maximum-size submissions** ($3 \times 50\text{ MB} = 150\text{ MB}$) will saturate `/tmp`, triggering fatal `ENOSPC: no space left on device` errors and cascading upload failures.

---

## 2. Comprehensive 20-Point Investigation Matrix

### Item 1: Exactly where admission middleware runs relative to Multer
- **Location**: `server/src/routes/responseRoutes.js:494-502`
- **Code Citation**:
  ```javascript
  // Public route - submit response
  router.post(
    '/:formId',
    validateObjectId('formId'),
    submissionLimiter,
    preValidateSubmissionForm,
    uploadAdmissionGate,      // <--- Line 499: Ingress Admission Middleware
    handleMultipartUpload,    // <--- Line 500: Multer Multipart Parser
    withMutationScope(submitResponse)
  );
  ```
- **Analysis**: `uploadAdmissionGate` runs at position #4 in the Express route middleware pipeline, directly and immediately preceding `handleMultipartUpload` (position #5). Prior to admission, `validateObjectId`, `submissionLimiter`, and `preValidateSubmissionForm` execute.

### Item 2: Whether admission occurs before Multer multipart parsing
- **Finding**: **YES — Admission strictly precedes Multer parsing.**
- **Code Citation**: `server/src/routes/responseRoutes.js:430-457`
  ```javascript
  export const uploadAdmissionGate = async (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return next();
    }

    try {
      const permit = await uploadAdmissionService.acquire({
        signal: req.signal,
        timeoutMs: 30000,
        metadata: { formId: req.params?.formId, ip: req.ip }
      });

      req.uploadPermit = permit;
      ...
      next();
    } catch (err) {
      ...
    }
  };
  ```
- **Analysis**: Because Express executes middleware sequentially and `uploadAdmissionGate` is an `async` function, control is not yielded to `handleMultipartUpload` (`next()`) until `uploadAdmissionService.acquire()` successfully resolves. If all admission permits are checked out, the request is held in an asynchronous queue. Multer never touches the request socket until an active permit is granted.

### Item 3: Whether request body is already spooled before controller execution
- **Finding**: **YES — Request body is fully spooled to disk prior to controller execution.**
- **Code Citation**: `server/src/routes/responseRoutes.js:318-377, 500-501`
  ```javascript
  export const createMultipartUploadHandler =
    (uploadInstance = upload) =>
    (req, res, next) => {
      ...
      uploadInstance.any()(req, res, (err) => {
        ...
        if (err) { ... }
        next(); // Calls next() ONLY after all parts are spooled to disk and validated
      });
    };
  ```
- **Analysis**: `uploadInstance.any()` completely consumes the incoming HTTP multipart stream, writes each file to `/tmp` via `multer.diskStorage`, parses non-file fields into `req.body`, and attaches file descriptors to `req.files`. Only after stream exhaustion does Multer invoke `next()`, which triggers `withMutationScope(submitResponse)`. Thus, when `submitResponse` begins, the entire payload is already written to `/tmp`.

### Item 4: Number of concurrent multipart parsers permitted
- **Finding**: Exactly **50 concurrent multipart parsers** (configurable via environment variable `UPLOAD_ADMISSION_MAX_CONCURRENT`).
- **Code Citation**: `server/src/services/uploadAdmissionService.js:127-130`
  ```javascript
  this.maxActive = Number.isInteger(options.maxActive) && options.maxActive > 0
    ? options.maxActive
    : parseInt(process.env.UPLOAD_ADMISSION_MAX_CONCURRENT, 10) || 50;
  ```
- **Analysis**: Because `uploadAdmissionGate` gates entry to `handleMultipartUpload`, the maximum number of requests executing `handleMultipartUpload` concurrently is mathematically bounded by `this.maxActive` ($P = 50$).

### Item 5: Maximum number of files per request
- **Finding**: **10 files per request**.
- **Code Citation**: `server/src/routes/responseRoutes.js:229-231, 307`
  ```javascript
  export const maxUploadFiles = process.env.MAX_UPLOAD_FILES
    ? parseInt(process.env.MAX_UPLOAD_FILES, 10)
    : 10;
  ...
  export const upload = multer({
    storage,
    limits: {
      fileSize: maxUploadFileSize,
      files: maxUploadFiles,
      fields: maxUploadFields,
      parts: maxUploadParts
    }
  });
  ```
- **Analysis**: Multer's `limits.files` rejects any request submitting $> 10$ files with a `MulterError` (`LIMIT_FILE_COUNT`), returning HTTP 400 (`responseRoutes.js:271-273`).

### Item 6: Maximum size per file
- **Finding**: **5 MB (5,242,880 bytes)**.
- **Code Citation**: `server/src/routes/responseRoutes.js:226-228, 306`, `docker-compose.yml:139`, `responseController.js:452-460`
  ```javascript
  export const maxUploadFileSize = process.env.MAX_FILE_SIZE
    ? parseInt(process.env.MAX_FILE_SIZE, 10)
    : 5 * 1024 * 1024; // 5MB default
  ```
- **Analysis**: Enforced at three levels:
  1. Multer limit: `limits.fileSize = 5242880` (`LIMIT_FILE_SIZE` returns HTTP 400).
  2. Container environment: `MAX_FILE_SIZE=${MAX_FILE_SIZE:-5242880}` in `docker-compose.yml:139`.
  3. Controller defense-in-depth: `file.size > maxSizeBytes` check in `responseController.js:455-460`.

### Item 7: Maximum aggregate size per request
- **Finding**:
  - **Multer / Application File Payload Bound**: **50 MB** ($10\text{ files} \times 5\text{ MB} = 52,428,800\text{ bytes}$).
  - **Reverse Proxy Ingress Body Bound**: **60 MB** (enforced by Nginx).
- **Code Citation**: `client/nginx.conf:65-67`
  ```nginx
  # Allow file uploads matching backend limits (5MB * 10 files = 50MB + buffer)
  client_max_body_size 60M;
  ```
- **Analysis**: Multer bounds file parts to $10 \times 5\text{ MB} = 50\text{ MB}$. Nginx allows up to 60 MB to accommodate multipart MIME boundaries, headers, and form metadata. Any request exceeding 60 MB is terminated at the Nginx edge with HTTP 413.

### Item 8: Temporary upload directory location
- **Finding**: `os.tmpdir()` (`/tmp` inside the Linux container).
- **Code Citation**: `server/src/routes/responseRoutes.js:286-301`
  ```javascript
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, os.tmpdir());
    },
    filename: (req, file, cb) => {
      const randomId = crypto.randomUUID();
      const filename = `upload-${randomId}.tmp`;
      if (!req._trackedTempFiles) {
        req._trackedTempFiles = new Set();
      }
      const fullPath = path.join(os.tmpdir(), filename);
      req._trackedTempFiles.add(fullPath);
      cb(null, filename);
    }
  });
  ```
- **Analysis**: Uploads are written to `/tmp/upload-<randomUUID>.tmp` using Node's standard `os.tmpdir()`. Each file path is tracked in `req._trackedTempFiles`.

### Item 9: Whether it is on disk, tmpfs or another filesystem
- **Finding**: **tmpfs (in-memory RAM filesystem) in production; overlayfs disk in staging.**
- **Code Citation**: `docker-compose.yml:109-110` vs. `docker-compose.staging.yml:86-137`
  - In `docker-compose.yml`:
    ```yaml
    read_only: true
    tmpfs:
      - /tmp:mode=1777,size=128M
    ```
  - In `docker-compose.staging.yml`: No tmpfs mount is specified; `/tmp` resides on the container writable overlayfs layer on the host disk.
- **Analysis**: In production containers, `/tmp` is strictly an in-memory `tmpfs` volume backed by host RAM, bounded to 128 MB.

### Item 10: Docker /tmp tmpfs configuration in docker-compose.yml
- **Finding**: Explicitly configured as `tmpfs: - /tmp:mode=1777,size=128M`.
- **Code Citation**: `docker-compose.yml:109-110`
  ```yaml
  server:
    container_name: paperless-server
    build:
      context: ./server
    ...
    read_only: true
    tmpfs:
      - /tmp:mode=1777,size=128M
  ```
- **Analysis**: Mount permissions are `1777` (world-writable with sticky bit), root is `read_only: true`, and maximum size is fixed at `128M` (134,217,728 bytes).

### Item 11: Mount used by Multer
- **Finding**: The `/tmp` mount configured in `docker-compose.yml:110`.
- **Analysis**: Since Multer calls `os.tmpdir()`, which returns `/tmp`, Multer writes directly to the 128 MB tmpfs mount inside the container.

### Item 12: Whether all temporary uploads share the same 128 MB mount
- **Finding**: **YES — All concurrent uploads share the exact same 128 MB tmpfs volume.**
- **Analysis**: There is no per-request or per-tenant disk partitioning. Every request writes to `/tmp`. Furthermore, OS utilities, Node.js process temporary buffers, and other services inside the container share this exact 128 MB pool.

### Item 13: Whether the 50 active permit limit limits multipart parsers
- **Finding**: **YES — The 50 active permit limit strictly limits concurrent multipart parsers.**
- **Code Citation**: `server/src/routes/responseRoutes.js:437-443, 499-500`
- **Analysis**: Ingress traffic cannot reach `handleMultipartUpload` without an acquired `UploadPermit`. Because `UploadAdmissionService` caps active permits at 50 (`this.activePermits < this.maxActive`), at most 50 concurrent requests can invoke Multer simultaneously.

### Item 14: Whether 100 waiting admission requests can retain disk files
- **Finding**: **NO — Waiting requests retain ZERO disk files.**
- **Code Citation**: `server/src/services/uploadAdmissionService.js:199-237`, `server/src/routes/responseRoutes.js:437-443`
- **Analysis**: Requests in the admission queue are suspended inside `uploadAdmissionGate` while awaiting permit resolution. They have not yet executed `next()`. Multer has not consumed the incoming socket stream. The request payload remains unparsed in the OS TCP network buffer. Hence, queued waiters allocate 0 bytes on disk/tmpfs.

### Item 15: Whether rejected requests create temporary files
- **Finding**: **NO — Rejected requests do not create or retain temporary files.**
- **Code Citation**: `server/src/routes/responseRoutes.js:321-326, 345-347, 384-423, 458-489`
- **Analysis**:
  1. *Pre-Multer rejections* (rate-limiting, invalid ID, unpublished form, queue full, draining): Rejected before `handleMultipartUpload`; 0 bytes/files created.
  2. *Multer rejections* (oversized file, too many files, bad boundary): If partial files were written during stream parsing, `createMultipartUploadHandler`'s error callback invokes `cleanup()`, which executes `cleanupRequestTempFiles(req)`, unlinking all tracked files via `fs.unlinkSync`.
  3. *Controller rejections* (schema validation, magic byte mismatch, conflict): The `finally` block in `submitResponse` (`responseController.js:1121`) unconditionally invokes `cleanupRequestTempFiles(req)`.

### Item 16: Whether cancelled requests leave files behind
- **Finding**: **NO — Cancelled / aborted requests are actively cleaned up.**
- **Code Citation**: `server/src/routes/responseRoutes.js:328-340`, `server/src/controllers/responseController.js:623-631, 1089-1097, 1120-1121`
  ```javascript
  // In createMultipartUploadHandler (Multer wrapper):
  const onAbort = () => { cleanup(); };
  const onClose = () => { if (!req.complete) { cleanup(); } };
  req.on('aborted', onAbort);
  req.on('close', onClose);
  ```
- **Analysis**: If a client disconnects or aborts during Multer ingestion, `req.on('aborted')` and `req.on('close')` trigger immediate unlinking. If a client disconnects during controller processing, `clientDisconnectHandler` aborts S3 streams, and the controller `finally` block invokes `cleanupRequestTempFiles(req)`. Moreover, `uploadAdmissionGate` (`responseRoutes.js:453-454`) attaches `res.on('close', releaseOnce)` to release the concurrency permit immediately.

### Item 17: Whether files are removed after controller failure
- **Finding**: **YES — Removed unconditionally in controller finally block.**
- **Code Citation**: `server/src/controllers/responseController.js:1088, 1120-1122`
  ```javascript
  } catch (error) {
    next(error);
  } finally {
    ...
    // Clean up temporary files from disk
    cleanupRequestTempFiles(req);
  }
  ```
- **Analysis**: Even upon unhandled exceptions, database transaction rollbacks, or S3 upload errors, the `finally` block guarantees execution of `cleanupRequestTempFiles(req)`, synchronously unlinking all files in `req._trackedTempFiles` and `req.files`.

### Item 18: Whether process crashes can leave temporary files
- **Finding**: **YES — Sudden process crashes leave orphan temporary files.**
- **Code Citation**: `server/src/server.js`, `server/src/utils/fileCleanup.js`
- **Analysis**:
  - If the Node.js process crashes abruptly (`SIGKILL`, kernel OOM kill, power loss, unhandled fatal native abort), JavaScript cleanup handlers, event listeners, and `finally` blocks cannot execute.
  - Any spooled files (`/tmp/upload-*.tmp`) will remain in `/tmp`.
  - **Vulnerability**: Paperless currently has **NO startup cleanup routine** to scan `os.tmpdir()` and purge stale `upload-*.tmp` files upon restart.
  - While recreating the container (`docker compose down && up`) resets the tmpfs, if the container restarts in place or runs on persistent disk (e.g. staging), orphan files persist indefinitely.

### Item 19: Actual worst-case simultaneous temporary disk usage
- **Derivation**:
  - Max active permits: $P = 50$ (`uploadAdmissionService.maxActive`).
  - Max files per request: $F = 10$ (`MAX_UPLOAD_FILES`).
  - Max size per file: $S = 5\text{ MB} = 5,242,880\text{ bytes}$ (`MAX_FILE_SIZE`).
  - Max file payload per request: $T = F \times S = 10 \times 5\text{ MB} = 50\text{ MB}$.
  - **Worst-case temporary disk usage**:
    $$\text{Disk}_{\text{worst-case}} = P \times T = 50 \times 50\text{ MB} = \mathbf{2,500\text{ MB}} = \mathbf{2.5\text{ GB}} \ (2,621,440,000\text{ bytes})$$
  *(Note: Upstream Nginx allows $60\text{ MB}$ total body size, but Multer only spools file parts to disk, bounding disk footprint to $2.5\text{ GB}$)*.

### Item 20: Reconcile 128 MB tmpfs vs 2.5 GB worst case: Is this an open deployment blocker?
- **Finding**: **YES — THIS IS A CRITICAL OPEN DEPLOYMENT BLOCKER.**
- **Mathematical Proof of Saturation**:
  $$\text{Concurrent 50MB Requests to Exhaust Tmpfs} = \frac{128\text{ MB}}{50\text{ MB}} = 2.56$$
- **Analysis**:
  - The application admission gate allows **50 concurrent uploads**.
  - The Docker tmpfs allocation supports only **2.56 concurrent max-size uploads**.
  - As few as **3 concurrent users** uploading their allowed quota ($3 \times 50\text{ MB} = 150\text{ MB}$) will immediately exhaust `/tmp`, producing:
    `Error: ENOSPC: no space left on device, write`
  - Because `server` runs with `read_only: true` (`docker-compose.yml:108`), no alternative writable filesystem exists. The container will fail to accept further uploads, health checks may fail, and the application will enter a degraded state.
  - **Verdict**: The application-level admission control ($P = 50$) is completely misaligned with the infrastructure-level disk dimensioning ($128\text{ MB}$).

---

## 3. Quantitative Resource Budget Comparison

| Parameter | Configuration Key / File Reference | Configured Value | Effective Bound |
|---|---|---|---|
| **Active Admission Capacity ($P$)** | `UPLOAD_ADMISSION_MAX_CONCURRENT` (`uploadAdmissionService.js:129`) | `50` | 50 concurrent requests |
| **Queue Capacity ($Q$)** | `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` (`uploadAdmissionService.js:133`) | `100` | 100 waiting requests |
| **Queue Timeout** | `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS` (`uploadAdmissionService.js:137`) | `30000` | 30 seconds |
| **Max Files Per Submission** | `MAX_UPLOAD_FILES` (`responseRoutes.js:230`) | `10` | 10 files |
| **Max File Size** | `MAX_FILE_SIZE` (`responseRoutes.js:227`) | `5242880` | 5.0 MB |
| **Max Request File Payload** | Calculated ($10 \times 5\text{ MB}$) | N/A | **50.0 MB** |
| **Nginx Max Body Size** | `client_max_body_size` (`client/nginx.conf:66`) | `60M` | 60.0 MB |
| **Theoretical Peak Disk Demand** | Calculated ($50 \times 50\text{ MB}$) | N/A | **2,500 MB (2.5 GB)** |
| **Configured Docker Tmpfs** | `tmpfs: - /tmp:mode=1777,size=128M` (`docker-compose.yml:110`) | `128M` | **128 MB** |
| **Tmpfs vs. Peak Demand Ratio** | $\frac{128\text{ MB}}{2500\text{ MB}}$ | N/A | **5.12% (19.5x Deficit)** |

---

## 4. Architectural Vulnerability & Failure Modes

```mermaid
flowchart TD
    Client["Client Upload Requests (P=50)"] --> Ingress["Nginx Edge (client_max_body_size 60M)"]
    Ingress --> Gate["uploadAdmissionGate (Admits up to 50)"]
    Gate --> Multer["handleMultipartUpload (Multer diskStorage)"]
    Multer --> Tmpfs["Container /tmp tmpfs (128 MB Limit)"]
    
    subgraph "Hazard Zone: ENOSPC"
        Tmpfs -- "Request 1 (50MB) + Request 2 (50MB) = 100MB" --> Safe["Remaining: 28MB"]
        Safe -- "Request 3 (50MB) Attempts Spooling" --> Crash["ENOSPC: No space left on device!"]
    end
```

### Primary Risk Vectors:
1. **Low-Concurrency DoS / Accidental ENOSPC**: Any 3 simultaneous benign users uploading form attachments totaling $> 128\text{ MB}$ will trigger `ENOSPC`.
2. **Crash-Induced Storage Leakage**: Crashes during Multer parsing leave temporary files on `/tmp` until container recreation, exacerbating the 128 MB ceiling.

---

## 5. Remediation Recommendations for Operations & SRE

To resolve the open deployment blocker without altering the read-only application codebase, the deployment configuration must be remediated:

### Recommendation 1: Expand Container `/tmp` Tmpfs in `docker-compose.yml` (Preferred)
Update `docker-compose.yml:110` to match the application's maximum concurrency budget:
```yaml
    tmpfs:
      - /tmp:mode=1777,size=2560M   # 2.5 GB ensures 50 concurrent 50MB uploads cannot cause ENOSPC
```
*(If RAM is constrained on host, mount `/tmp` to an ephemeral host SSD volume with automatic cleanup)*.

### Recommendation 2: Harmonize Admission Limit with Existing 128 MB Tmpfs (Alternative)
If host RAM cannot support a 2.5 GB tmpfs, tune application admission down to match the 128 MB constraint via environment variables in `docker-compose.yml`:
```yaml
    environment:
      - UPLOAD_ADMISSION_MAX_CONCURRENT=2   # 2 * 50MB = 100MB < 128MB
```
*(Note: This restricts global upload throughput to 2 concurrent submissions)*.

### Recommendation 3: Add Startup Orphan Cleanup
Implement a container entrypoint or application bootstrap routine that sweeps `/tmp/upload-*.tmp` older than 1 hour upon service initialization to recover disk space following process crashes.

---

## 6. Audit Sign-off

- **Mandate Compliance**: Strictly read-only audit. No source code or configuration files were modified.
- **Verification Status**: Complete. All 20 audit points verified with exact file paths, line citations, and mathematical proofs.
- **Deployment Status**: **BLOCKED** pending resolution of the 128 MB tmpfs vs. 2.5 GB peak demand mismatch.
