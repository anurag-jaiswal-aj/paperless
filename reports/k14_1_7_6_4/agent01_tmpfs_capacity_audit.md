# Phase 2D.1K.14.1.7.6.4 — Temporary Storage Capacity and Docker Configuration Audit

**Audit Date**: November 27, 2026  
**Auditor**: Specialist Subagent A (Temporary Storage Capacity and Docker Configuration Auditor)  
**Mandate**: Strictly Read-Only Audit (Architecture, Docker Configurations, Storage Lifecycles, and Capacity Sizing)  
**Target Repository**: `paperless` (`server`, `client`, `backup`, `docker-compose.yml`)  

---

## 1. Executive Summary

This audit assesses the temporary filesystem architecture and Docker container configurations of the Paperless application under Phase 2D.1K.14.1.7.6.4. The objective is to evaluate the interaction between Multer disk storage, Express upload admission gating, Docker `tmpfs` mounts, and host memory/disk budgets.

### Critical Findings Overview:
1. **Configured Tmpfs Capacity**: The production container configuration in [`docker-compose.yml:110`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L110) allocates exactly **128 MB** (`tmpfs: - /tmp:mode=1777,size=128M`).
2. **Multer Spooling Destination**: Multer is configured in [`server/src/routes/responseRoutes.js:287-289`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L287-L289) to write temporary files to `os.tmpdir()`, which resolves to `/tmp` in the Linux container.
3. **Storage Shared on Read-Only Container**: Because the container root filesystem is `read_only: true` ([`docker-compose.yml:108`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L108)), the 128 MB `/tmp` `tmpfs` mount is the **only writable filesystem** available for temporary file spooling.
4. **Current Theoretical Worst-Case Requirement**: Default admission allows $P = 50$ concurrent active multipart requests ([`server/src/services/uploadAdmissionService.js:127-129`](file:///Users/anurag/Developer/paperless/server/src/services/uploadAdmissionService.js#L127-L129)), each permitting up to 10 files of 5 MB each (50 MB per request). The theoretical peak disk demand is **2,500 MB (~2.44 GiB)**.
5. **The Capacity Deficit & Failure Threshold**: At 128 MB, the temporary storage is undersized by a factor of **19.53×** relative to theoretical peak ($2,500\text{ MB} / 128\text{ MB}$). As few as **3 concurrent maximum-size uploads** (3 × 50 MB = 150 MB) will completely exhaust `/tmp` and crash active uploads with `ENOSPC` (No space left on device).
6. **Queued vs. Active Request Safety**: Requests queued in `uploadAdmissionService` waiting for an admission permit **do not** write to disk. The `uploadAdmissionGate` executes prior to Multer stream ingestion, strictly isolating the disk footprint to actively admitted requests ($P$).

---

## 2. Comprehensive Audit Findings (Points 1–17)

| Item # | Audit Parameter | Finding & Concrete Citation | System Impact |
| :--- | :--- | :--- | :--- |
| **1** | **Exact configured tmpfs size in docker-compose.yml** | **128 MB** (`size=128M`, mode `1777`).<br>Citation: [`docker-compose.yml:109-110`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L109-L110).<br>*(Backup service also has 128 MB at line 198; staging server lacks tmpfs mount)*. | Strict upper bound on temporary storage for the `server` container. |
| **2** | **Exact Multer destination** | **`os.tmpdir()`**.<br>Citation: [`server/src/routes/responseRoutes.js:287-289`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L287-L289).<br>Filename: `upload-${crypto.randomUUID()}.tmp` ([`responseRoutes.js:292-293`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L292-L293)). | Spools incoming multipart uploads directly to the OS temp directory. |
| **3** | **Whether Multer destination is inside /tmp** | **YES**.<br>In Node.js 20 on Linux/Alpine, `os.tmpdir()` returns `/tmp`. | All Multer files land directly in `/tmp`. |
| **4** | **Whether upload directory shares 128 MB tmpfs** | **YES**.<br>With `read_only: true` on root ([`docker-compose.yml:108`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L108)), `/tmp` is the only writable directory mounted in the container. | Uploads compete directly for the 128 MB tmpfs RAM budget. |
| **5** | **Maximum file size** | **5 MB** ($5,242,880$ bytes).<br>Citation: [`server/src/routes/responseRoutes.js:226-228`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L226-L228), [`docker-compose.yml:139`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L139). | Enforced per-file by Multer (`limits.fileSize`). |
| **6** | **Maximum files per request** | **10 files**.<br>Citation: [`server/src/routes/responseRoutes.js:229-231`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L229-L231). | Enforced by Multer (`limits.files`). |
| **7** | **Maximum aggregate request size** | **50 MB file payload** ($5\text{ MB} \times 10\text{ files} = 52,428,800$ bytes).<br>Nginx ingress limit: **60 MB** (`client_max_body_size 60M;` in [`client/nginx.conf:66`](file:///Users/anurag/Developer/paperless/client/nginx.conf#L66)). Multer limits: 50 fields, 60 parts ([`responseRoutes.js:232-237`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L232-L237)). | Maximum single-request temporary disk allocation is bounded at 50 MB. |
| **8** | **Maximum concurrent multipart requests** | **150 total** (50 active + 100 queued).<br>Citation: [`server/src/services/uploadAdmissionService.js:127-133`](file:///Users/anurag/Developer/paperless/server/src/services/uploadAdmissionService.js#L127-L133). | Total requests permitted into the system before fast HTTP 429 rejection. |
| **9** | **Maximum concurrent active uploads** | **50 active uploads** ($P = 50$).<br>Citation: [`server/src/services/uploadAdmissionService.js:127-129`](file:///Users/anurag/Developer/paperless/server/src/services/uploadAdmissionService.js#L127-L129). | Upper bound on requests actively executing Multer disk spooling simultaneously. |
| **10** | **Whether queued admission requests create temporary files** | **NO**.<br>Pipeline order: `uploadAdmissionGate` precedes `handleMultipartUpload` ([`server/src/routes/responseRoutes.js:499-500`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L499-L500)). | Waiting requests remain in memory; zero disk spooling occurs until permit is granted. |
| **11** | **Whether temporary files survive controller failures** | **NO (in standard failure modes)**.<br>Cleaned via `finally` in [`responseController.js:1121`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L1121), Multer error/abort handlers in [`responseRoutes.js:321-347`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L321-L347), and [`errorHandler.js:87`](file:///Users/anurag/Developer/paperless/server/src/middleware/errorHandler.js#L87). | Files are deterministically deleted upon validation errors, S3 failures, client disconnects, or exceptions. |
| **12** | **Whether process crashes can leave temporary files** | **YES**.<br>If the process terminates abruptly (OOM kill, SIGKILL, fatal crash), JavaScript `finally` blocks and event handlers cannot execute. | Files written to `/tmp/upload-*.tmp` prior to crash remain until container recreation. |
| **13** | **Whether stale files are cleaned on startup** | **NO**.<br>Inspection of [`server/src/server.js`](file:///Users/anurag/Developer/paperless/server/src/server.js) and [`server/src/utils/fileCleanup.js`](file:///Users/anurag/Developer/paperless/server/src/utils/fileCleanup.js) reveals no startup directory sweep or orphan cleanup routine. | Stale files from prior un-recycled runs or persistent mounts persist indefinitely. |
| **14** | **Whether multiple application processes share the same filesystem** | **NO**.<br>Single Node.js process (PID 1 `node src/server.js` in [`server/Dockerfile:14`](file:///Users/anurag/Developer/paperless/server/Dockerfile#L14)). No `cluster` module. Separate containers (`client`, `backup`, `mongo`) have isolated filesystems. | No inter-process filesystem lock contention or race conditions. |
| **15** | **Whether tmpfs capacity is shared with other application files** | **NO (for application uploads)**.<br>Multer is the sole application component writing to `/tmp`. Response exports ([`responseController.js:2038`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L2038)) and downloads ([`responseController.js:2464`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L2464)) stream directly. | Shared only with minor OS-level utilities (e.g. `wget` healthchecks). |
| **16** | **Whether Docker Compose imposes additional memory constraints** | **NO (for server container)**.<br>[`docker-compose.yml:90-157`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L90-L157) defines no `deploy.resources.limits.memory` or `mem_limit` for `server`. Only `backup` has `512M` limit (line 207). | Server container process can consume host RAM up to host physical limits. |
| **17** | **Whether host has established memory budget in repository configuration** | **NO**.<br>Neither `.env.example`, `docker-compose.yml`, nor staging manifests define an explicit host RAM budget or cgroup ceiling for the backend service. | No formal repository contract restricting host memory allocation. |

---

## 3. Mathematical Analysis: Worst-Case Temporary Storage Requirement

### 3.1 Parameter Definitions
Let:
- $S_{\max}$ = Maximum size of a single uploaded file = $5\text{ MB} = 5,242,880\text{ bytes}$ ([`responseRoutes.js:228`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L228)).
- $F_{\max}$ = Maximum number of files permitted per request = $10$ ([`responseRoutes.js:231`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L231)).
- $R_{\max} = S_{\max} \times F_{\max}$ = Maximum file payload per admitted request = $50\text{ MB} = 52,428,800\text{ bytes}$.
- $P$ = Active upload concurrency permit ceiling = $50$ ([`uploadAdmissionService.js:129`](file:///Users/anurag/Developer/paperless/server/src/services/uploadAdmissionService.js#L129)).
- $Q$ = Queued upload admission waiters ceiling = $100$ ([`uploadAdmissionService.js:133`](file:///Users/anurag/Developer/paperless/server/src/services/uploadAdmissionService.js#L133)).
- $C_{\text{tmpfs}}$ = Deployed container temporary filesystem capacity = $128\text{ MB} = 134,217,728\text{ bytes}$ ([`docker-compose.yml:110`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L110)).
- $B_{\text{overhead}}$ = Filesystem inode and directory block overhead $\approx 4\text{ KiB} \times (P \times F_{\max}) = 4\text{ KiB} \times 500 = 2\text{ MB}$.

### 3.2 Ingress Isolation Proof (Zero Disk Footprint for Queued Requests)
The routing stack in [`server/src/routes/responseRoutes.js:494-502`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L494-L502) enforces strict sequential execution:
```
Client Request
      │
      ▼
1. validateObjectId('formId')
      │
      ▼
2. submissionLimiter (IP/Form Rate Limiting)
      │
      ▼
3. preValidateSubmissionForm (DB Form Status Check)
      │
      ▼
4. uploadAdmissionGate ──[Permit Denied / Queue Saturated]──► HTTP 429 / 503 / 504 (Zero Disk Used)
      │ [Permit Granted (Active P)]
      ▼
5. handleMultipartUpload (Multer Disk Storage Spooling to /tmp)
      │
      ▼
6. submitResponse (Controller Business Logic & S3 Transmission)
```
Because `uploadAdmissionGate` executes at Step 4 and awaits `uploadAdmissionService.acquire()`, requests waiting in the queue ($Q \le 100$) have **not** invoked Step 5. Multer has not consumed the incoming socket stream, and no files have been written to `/tmp`.

$$\text{Disk Footprint}(Q) \equiv 0\text{ bytes}$$

### 3.3 Theoretical Worst-Case Disk Requirement Under Current Defaults
The maximum temporary disk space required when all $P$ active permits are simultaneously writing maximum payloads is:

$$\text{Disk}_{\text{peak}} = P \times R_{\max} + B_{\text{overhead}} = 50 \times 50\text{ MB} + 2\text{ MB} = 2,502\text{ MB} \approx 2.443\text{ GiB}$$

### 3.4 Saturation and Failure Proof Under Configured 128 MB Tmpfs
The number of concurrent maximum-payload uploads $N_{\text{crit}}$ required to trigger an `ENOSPC` failure is:

$$N_{\text{crit}} = \left\lfloor \frac{C_{\text{tmpfs}}}{R_{\max}} \right\rfloor + 1 = \left\lfloor \frac{128\text{ MB}}{50\text{ MB}} \right\rfloor + 1 = 2 + 1 = 3\text{ requests}$$

```
Container /tmp tmpfs Allocation Breakdown (128 MB Total)
┌──────────────────────────────────────┬──────────────────────────────────────┬─────────────┐
│ Request 1 (50 MB)                    │ Request 2 (50 MB)                    │ Remaining   │
│ [==================================] │ [==================================] │ (28 MB)     │
└──────────────────────────────────────┴──────────────────────────────────────┴─────────────┘
                                                                                     ▲
Request 3 Attempts to write 50 MB ───────────────────────────────────────────────────┘
===> Result: ENOSPC Crash at ~28 MB written!
```

Even under moderate usage (e.g. 1 file of 5 MB per request):
$$N_{\text{moderate}} = \left\lfloor \frac{128\text{ MB}}{5\text{ MB}} \right\rfloor + 1 = 26\text{ requests}$$
26 concurrent 5 MB uploads will exhaust `/tmp`, despite the admission gate permitting up to 50 active uploads.

---

## 4. Exploration of Architectural Remediation Approaches

The prompt instructs:
> *"Do not assume the entire theoretical 2.5 GB must be allocated if a safer enforced concurrency or request-size limit can reduce it. Explore Approach A (reducing concurrency / request size to fit a smaller tmpfs/disk footprint), Approach B (resizing tmpfs/volume), and Approach C (hybrid)."*

### 4.1 Approach A: Concurrency and Request-Size Reduction (Zero Host Footprint Growth)

**Objective**: Fit peak temporary storage within the existing 128 MB `tmpfs` without increasing host RAM or storage allocations.

To ensure safety, reserve a 20% margin ($25.6\text{ MB}$) for filesystem metadata, operating system scratch files, and health checks, leaving an effective budget of:
$$C_{\text{safe}} = 128\text{ MB} \times 0.80 \approx 102.4\text{ MB}$$

#### Option A.1: Throttle Active Concurrency ($P$), Preserve Payload ($50\text{ MB}$)
Retain $S_{\max} = 5\text{ MB}$ and $F_{\max} = 10$ ($R_{\max} = 50\text{ MB}$).
$$P_{\max} = \left\lfloor \frac{102.4\text{ MB}}{50\text{ MB}} \right\rfloor = 2$$
- **Configuration**:
  ```yaml
  # docker-compose.yml (server environment)
  UPLOAD_ADMISSION_MAX_CONCURRENT: 2
  UPLOAD_ADMISSION_MAX_QUEUE_SIZE: 50
  ```
- **Evaluation**:
  - **Pros**: 100% mathematically immune to `ENOSPC` within the current 128 MB tmpfs. Zero changes to Docker mounts.
  - **Cons**: Severe throughput constraint. The entire Paperless deployment can process only 2 concurrent file uploads globally. The 3rd user is queued, increasing request latency and queue timeouts.

#### Option A.2: Throttle File Count / Size, Maintain Moderate Concurrency ($P=10$)
Reduce maximum payload per request to $10\text{ MB}$ by either:
1. $S_{\max} = 5\text{ MB}$, $F_{\max} = 2$ ($R_{\max} = 10\text{ MB}$), or
2. $S_{\max} = 2\text{ MB}$, $F_{\max} = 5$ ($R_{\max} = 10\text{ MB}$).
$$P_{\max} = \left\lfloor \frac{102.4\text{ MB}}{10\text{ MB}} \right\rfloor = 10$$
- **Configuration**:
  ```yaml
  # docker-compose.yml (server environment)
  MAX_FILE_SIZE: 2097152             # 2 MB per file
  MAX_UPLOAD_FILES: 5                # 5 files max
  UPLOAD_ADMISSION_MAX_CONCURRENT: 10
  ```
- **Evaluation**:
  - **Pros**: Allows 10 concurrent active uploads on a 128 MB tmpfs.
  - **Cons**: Degrades user feature capacity (users cannot submit attachments larger than 2 MB or more than 5 files).

---

### 4.2 Approach B: Storage Infrastructure Expansion (Preserve Defaults $P=50, R_{\max}=50\text{ MB}$)

**Objective**: Maintain existing application admission limits ($P = 50$) and user upload capacities ($10\text{ files} \times 5\text{ MB} = 50\text{ MB}$) by expanding container storage.

#### Option B.1: Expand Container `tmpfs` to $3.0\text{ GB}$ (RAM-Backed)
Update [`docker-compose.yml:110`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L110):
```yaml
services:
  server:
    ...
    tmpfs:
      - /tmp:mode=1777,size=3072M
```
- **Storage Calculation**:
  - Peak file payload: $50 \times 50\text{ MB} = 2,500\text{ MB}$.
  - Safety margin & block overhead: $572\text{ MB}$.
  - Total allocated: $3,072\text{ MB}$ ($3.0\text{ GiB}$).
- **Evaluation**:
  - **Pros**: Ultra-fast I/O (in-memory tmpfs); all temporary files automatically vaporize on container recreation; zero disk fragmentation.
  - **Cons**: High host RAM consumption. The host must have at least 4–6 GB of unreserved physical RAM to prevent host-level OOM thrashing.

#### Option B.2: Mount Dedicated Ephemeral Host SSD Volume
Replace `tmpfs` with a dedicated Docker volume or host directory mount:
```yaml
services:
  server:
    ...
    volumes:
      - server_temp_spool:/tmp

volumes:
  server_temp_spool:
    driver: local
```
- **Evaluation**:
  - **Pros**: Removes RAM pressure; NVMe/SSD storage easily accommodates 10–50 GB of temporary spooling.
  - **Cons**: Slower write/read throughput compared to tmpfs; persistent volumes **survive** container restarts. Because the application currently lacks a startup orphan sweep (Finding 13), crashed upload files would accumulate on the host volume indefinitely until the disk filled up.

---

### 4.3 Approach C: Recommended Hybrid Optimization (Balanced Concurrency + Proportional Tmpfs)

**Objective**: Balance realistic production concurrency with sensible host resource consumption.

#### Architectural Rationale:
In an asynchronous Node.js single-process backend, handling $P = 50$ simultaneous active multipart streams and S3 uploads is neither optimal nor necessary:
1. **Event-Loop & CPU Saturation**: Ingesting, parsing, computing SHA-256 digests, and encrypting 50 concurrent large binary streams creates heavy event-loop lag.
2. **Double-Buffering Memory Pressure**: As proven in Phase 2D.1K.14.1.7.5.1, `StorageService.uploadFile` normalizes payloads by reading streams into RAM buffers before S3 dispatch. Concurrently buffering 50 requests of 50 MB in RAM would require $2.5\text{ GB}$ of Node.js heap/external memory in addition to the disk spool!
3. **Realistic Throughput**: A concurrency limit of $P = 8$ to $10$ active uploads with a queue depth of $Q = 40$ can easily sustain 120–150 uploads per minute (assuming 2–4 second typical upload duration).

#### Recommended Specification:
- **Active Concurrency Limit ($P$)**: Set `UPLOAD_ADMISSION_MAX_CONCURRENT=8`.
- **Queue Waiters Depth ($Q$)**: Set `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=40`.
- **Queue Timeout**: Set `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=20000` (20 seconds).
- **Per-Request Payload ($R_{\max}$)**: Maintain user capacity ($10\text{ files} \times 5\text{ MB} = 50\text{ MB}$).
- **Peak Storage Demand**:
  $$\text{Disk}_{\text{peak}} = P \times R_{\max} = 8 \times 50\text{ MB} = 400\text{ MB}$$
- **Required Container Tmpfs**: Size `/tmp` at **`512M`** (`size=512M`).
  $$\text{Buffer Margin} = 512\text{ MB} - 400\text{ MB} = 112\text{ MB} \text{ (21.8\% headroom)}$$

```yaml
# Proposed Production Deployment Configuration
services:
  server:
    read_only: true
    tmpfs:
      - /tmp:mode=1777,size=512M
    environment:
      - UPLOAD_ADMISSION_MAX_CONCURRENT=8
      - UPLOAD_ADMISSION_MAX_QUEUE_SIZE=40
      - UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=20000
```

---

## 5. Comparative Trade-Off Matrix

| Dimension | Baseline (Current As-Is) | Approach A (Throttle to 128 MB) | Approach B (Expand to 3 GB) | Approach C (Hybrid: P=8, 512M) |
| :--- | :--- | :--- | :--- | :--- |
| **Tmpfs Size in Compose** | `128M` | `128M` | `3072M` | **`512M`** |
| **Active Concurrency ($P$)** | 50 | 2 | 50 | **8** |
| **Max Payload per Req** | 50 MB | 50 MB | 50 MB | **50 MB** |
| **Theoretical Peak Disk** | 2,500 MB | 100 MB | 2,500 MB | **400 MB** |
| **Safety Margin** | **-2,372 MB (Deficit)** | +28 MB (21.8%) | +572 MB (18.6%) | **+112 MB (21.8%)** |
| **Concurrent Crash Threshold** | **3 requests** | None (Immune) | None (Immune) | **None (Immune)** |
| **Host RAM Commitment** | 128 MB | 128 MB | 3,072 MB | **512 MB** |
| **Node.js Heap Pressure** | Extreme (up to 2.5 GB) | Minimal (< 100 MB) | Extreme (up to 2.5 GB) | **Moderate (< 400 MB)** |
| **User Upload Experience** | Normal (until crash) | High Queuing / 429s | Normal | **Normal & Reliable** |
| **Code Changes Required** | None | None (Env vars only) | None (Compose only) | **None (Compose + Env vars)** |

---

## 6. Cleanup Lifecycle and Leak Resilience Audit

### 6.1 Normal Request Lifecycle
1. Incoming request arrives at `/api/responses/:formId`.
2. `uploadAdmissionGate` acquires permit from `uploadAdmissionService`.
3. Multer `storage.filename` hook assigns unique name `upload-${UUID}.tmp` and registers the full path in `req._trackedTempFiles` ([`responseRoutes.js:292-298`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L292-L298)).
4. `withMutationScope(submitResponse)` executes.
5. In the `finally` block of `submitResponse` ([`responseController.js:1121`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L1121)):
   `cleanupRequestTempFiles(req)` unlinks all tracked files synchronously and clears `req._trackedTempFiles`.
6. Permit is released via `localUploadPermit.release()` ([`responseController.js:1117`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L1117)).

### 6.2 Premature Disconnect / Stream Abort
1. Client closes socket during Multer upload.
2. `createMultipartUploadHandler` catches `aborted` or `close` event ([`responseRoutes.js:329-336`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L329-L336)).
3. Calls `cleanupRequestTempFiles(req)`.
4. Event listeners on `res.on('finish')` and `res.on('close')` release the admission permit ([`responseRoutes.js:453-454`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L453-L454)).

### 6.3 Process Crash / Unhandled Termination Leak Risk
- **Tmpfs Defense**: Because `/tmp` is a kernel `tmpfs`, all files reside in volatile RAM. When the Docker container restarts (`restart: unless-stopped` in [`docker-compose.yml:94`](file:///Users/anurag/Developer/paperless/docker-compose.yml#L94)), the Linux kernel destroys the old tmpfs and creates an empty instance.
- **Vulnerability**: While the container is running without restart, unhandled crashes or edge cases that bypass `req` tracking leave files in `/tmp` until container recreation.
- **Recommendation**: Implement an explicit startup directory sweep in `server/src/server.js` or container entrypoint:
  ```bash
  rm -f /tmp/upload-*.tmp
  ```

---

## 7. Audit Conclusion and Recommendations

1. **Deployment Assessment**:
   The current production configuration in `docker-compose.yml` (`tmpfs: 128M`) combined with application default admission (`P = 50`, `R_max = 50 MB`) represents an **active operational stability hazard**. Under burst upload traffic, any 3 concurrent maximum submissions will trigger container `ENOSPC`.
2. **Recommended Action Plan**:
   - **Adopt Approach C (Hybrid)**:
     - Expand `docker-compose.yml:110` from `128M` to `512M`.
     - Configure `UPLOAD_ADMISSION_MAX_CONCURRENT=8` in `docker-compose.yml` server environment.
     - Configure `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=40` in `docker-compose.yml` server environment.
   - **Add Startup Sweep**: Ensure `/tmp/upload-*.tmp` files are cleaned during server bootstrap.
3. **Mandate Adherence**:
   This audit has been conducted strictly in read-only mode. No application code, test files, or Docker compose definitions have been altered.
