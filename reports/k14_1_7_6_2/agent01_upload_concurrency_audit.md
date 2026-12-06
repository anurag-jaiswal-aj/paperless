# Application-Level Upload Concurrency Audit Report
**Phase**: 2D.1K.14.1.7.6.2  
**Role**: Agent A — Application-Level Upload Concurrency Auditor  
**Scope**: Strictly Read-Only Audit of File Upload Concurrency, Admission Control, and Transport Bounds  
**Target Repository**: `paperless`  
**Git Baseline Commit**: `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  

---

## Executive Summary & Critical Proof Obligation (PO-A)

### Proof Obligation PO-A: Enforced Concurrency Limits
> **Question**: Does Paperless possess a real, enforced application-level upload concurrency limit, or is upload concurrency bounded solely at the transport socket layer (`maxSockets: 50`) and the IP rate-limiter layer?

**Definitive Finding**:
**Paperless does NOT possess an application-level upload concurrency limit.**
There is no application-level semaphore, admission queue, token bucket, or in-flight upload limiter anywhere in Express middleware, Multer, `responseController.js`, `StorageService.js`, or `S3StorageProvider.js`.

Upload concurrency is bounded **strictly at the transport socket layer** by the AWS SDK v3 `@smithy/node-http-handler` default connection pool limit (`maxSockets: 50`), and throttled at the ingress layer solely by the time-windowed IP rate limiter (`submissionLimiter`: 50 submissions per IP per hour per form).

### Concurrency Metrics Summary Table

| Metric | Enforced Value | Governing Mechanism & Location |
| :--- | :--- | :--- |
| **Maximum Simultaneous HTTP Requests** | **Unbounded** | Node.js HTTP server default (`server.js:1196`); bounded only by OS socket backlog / file descriptors. |
| **Maximum Admitted Upload Operations** | **Unbounded** | No application admission gate; `quiescenceGate` (`quiescenceGate.js:691`) tracks in-flight count for drain accounting but does not throttle or reject admissions. |
| **Maximum Open Source Streams** | **Unbounded** | Each admitted request in `submitResponse` (`responseController.js:644`) opens `fs.createReadStream` prior to transport socket acquisition. |
| **Maximum Pending Upload Requests** | **Unbounded** | Enqueued in Node.js event loop and AWS SDK HTTP agent request queue (`requests[targetHost]`), subject only to `S3_UPLOAD_TIMEOUT_MS` (30s). |
| **Maximum Active S3 HTTP Requests** | **50** | Enforced by `@smithy/node-http-handler` default `maxSockets = 50` in `S3Client`. |
| **Maximum Active Uploads Per Process** | **50 on-the-wire** | 50 concurrent active S3 PUT sockets; excess admitted requests wait in HTTP agent queue with open file descriptors. |
| **Maximum Active Uploads Across Deployment**| **50 on-the-wire** | Multiplier = **1**. Single-instance deployment lease (`instanceLeaseService.js:72-100`, `docker-compose.yml:95-97`) strictly limits the deployment to 1 active mutating instance. |
| **Maximum Active Uploads Per S3 Client** | **50** | Exactly 1 `S3Client` singleton exists per process (`S3StorageProvider.js:860`), maintaining a single HTTP/HTTPS agent pool of 50 sockets. |

---

## Detailed Investigation: Mandated Items (1–20)

### 1. Production Upload Entry Points
**Finding**: There is exactly **one** production upload entry point in the entire application codebase:
- **Route**: `POST /api/responses/:formId`
- **Definition**: [server/src/routes/responseRoutes.js](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L419-L426)
- **Controller**: `submitResponse` in [server/src/controllers/responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L184)

No other route or controller handles file uploads. Form creation, question management, AI assistance, authentication, and user settings do not accept or upload files.

---

### 2. Trace of Entry Point to `StorageService.uploadFile()`
The complete end-to-end execution trace for an incoming upload request:

1. **Ingress Middleware Stack** ([server/src/server.js](file:///Users/anurag/Developer/paperless/server/src/server.js#L174-L202)):
   - `requestCorrelation`: Attaches correlation IDs and initializes AsyncLocalStorage context.
   - `createIngressGate()`: Validates `X-Paperless-Ingress-Secret` from reverse proxy (Nginx).
   - `httpAccessLogger`: Logs structured request metadata.
   - `helmet()`, `cors()`, `express.json({ limit: '100kb' })`, `express.urlencoded(...)`, `cookieParser()`, `csrfProtection`.
2. **Quiescence Barrier** ([server/src/server.js](file:///Users/anurag/Developer/paperless/server/src/server.js#L358), [server/src/middleware/quiescenceGate.js](file:///Users/anurag/Developer/paperless/server/src/middleware/quiescenceGate.js#L527-L766)):
   - Verifies system is not shutting down (`mutationAdmissionState === 'OPEN'`).
   - Verifies instance lease is valid (`isInstanceLeaseValid()`).
   - Verifies database is connected and no backup quiescence lease is active (`isQuiescenceActive()`).
   - Increments `inFlightMutationCount++` for tracking, sets `req._quiescenceContext`, and proceeds.
3. **Route Middleware Stack** ([server/src/routes/responseRoutes.js](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L419-L426)):
   - `validateObjectId('formId')`: Validates 24-char hex MongoDB ObjectId.
   - `submissionLimiter`: Rate-limits by IP and `formId` (50 submissions/hour/IP).
   - `preValidateSubmissionForm`: Queries MongoDB (`Form.findById(formId)`), checks published status.
   - `handleMultipartUpload`: Multer middleware (`upload.any()`). Streams incoming multipart form data directly to disk at `/tmp/upload-<uuid>.tmp` using `multer.diskStorage`.
   - `withMutationScope(submitResponse)`: Wraps controller in tracked mutation promise scope.
4. **Controller Logic** ([server/src/controllers/responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L184-L665)):
   - Answers structure validation, field-length checks, and magic byte file inspection (`fileTypeFromFile` at lines 457–519).
   - Idempotency key pre-check (`Response.findOne({ formId, idempotencyKey })`).
   - Atomic reservation acquisition: `SubmissionReservationManager.acquire(formId)` (lines 576–583).
   - Sequential file upload loop: `for (const item of filesToUpload)` (line 634).
   - Stream instantiation: `const fileStream = fs.createReadStream(item.file.path)` (line 644).
   - Reservation staging registration: `SubmissionReservationManager.recordStagedKey(...)` (line 649).
   - Invocation: `storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, { ... })` (lines 659–664).
5. **Storage Service Execution** ([server/src/services/StorageService.js](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L272-L364)):
   - Asserts mutation allowed (`assertStorageMutationAllowed` at line 273).
   - Wraps in `trackStorageOperation` (line 274).
   - Instantiates `streamTransform = new HashingByteCounterTransform({ maxBytes })` (line 311).
   - Writes write-ahead journal: `StorageJournal.create([... status: DISPATCHED ...])` (lines 318–335).
   - Executes stream upload: `executeStreamUpload` pipes `sourceStream.pipe(transform)` (lines 351–360).
6. **S3 Provider Remote Dispatch** ([server/src/services/S3StorageProvider.js](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L124-L167)):
   - Arm acquisition timeout signal (`createTimeoutSignal`, default 30,000ms, line 149).
   - Constructs `PutObjectCommand({ Bucket, Key, Body: transform, ContentType, Metadata })` (lines 152–158).
   - Dispatches to AWS SDK: `await this.client.send(command, { abortSignal: signal })` (line 160).

---

### 3. Sequential vs. Parallel Uploads Within a Request
**Finding**: Sequential within a request.
- In [server/src/controllers/responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L634-L694):
  ```javascript
  for (const item of filesToUpload) {
    ...
    const uploadResult = await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, { ... });
    ...
  }
  ```
- Each file in a multi-file form submission is read and uploaded to S3 one at a time using `await`.
- Promotion to permanent storage (`storageService.copyFile`) is likewise executed sequentially in a `for (const staged of stagedFiles)` loop ([responseController.js:697-750](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L697-L750)).

---

### 4. Simultaneous Uploads Across Different Requests
**Finding**: Different requests upload simultaneously without restriction.
- Express dispatches concurrent HTTP requests onto the Node.js event loop concurrently.
- Multiple clients submitting forms concurrently will each execute their `submitResponse` handler in parallel.
- All concurrent requests enter the `for (const item of filesToUpload)` loop concurrently and issue concurrent `storageService.uploadFile` and S3 `client.send(PutObjectCommand)` calls.

---

### 5. Admission Control vs. Transport Limiting
**Finding**: Concurrency is limited **only by transport** (`maxSockets: 50`).
- There is **no application-level admission control** (no semaphore, no queue, no worker pool, no token bucket, no `p-limit`).
- Express and Multer accept incoming connections, parse multipart streams to `/tmp`, validate fields, and invoke `StorageService.uploadFile` unconditionally.
- Concurrency limiting occurs exclusively inside `@smithy/node-http-handler` (the HTTP transport layer of AWS SDK v3), where the HTTP agent's `maxSockets: 50` pool throttles outgoing HTTP socket dispatch to MinIO/S3.

---

### 6. Identification of Semaphores or Queues
**Finding**:
- **Application Layer**: No semaphore or queue exists for uploads or storage mutations.
- **Other Codebase Areas**:
  - `UnifiedComputePipelineCoordinator.js` maintains an IP concurrency queue strictly for bcrypt CPU worker tasks in login protection.
- **Transport Layer**:
  - `@smithy/node-http-handler` maintains an internal FIFO request queue: `agent.requests[targetHost]`. When all 50 sockets are active, new PutObject commands wait in this queue.

---

### 7. Concurrency Limiter Scope: Process-Local vs. Shared
**Finding**:
- The rate limiter (`submissionLimiter` in [server/src/routes/responseRoutes.js](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L28-L35)) utilizes `express-rate-limit`'s default in-memory `MemoryStore`: strictly **process-local**.
- The HTTP transport agent pool (`maxSockets = 50`) is instantiated within the process's singleton `S3Client`: strictly **process-local**.
- Neither limit is shared across cluster workers or containers via Redis or MongoDB.

---

### 8. Stream Opening Relative to Admission
**Finding**: Pending requests open source streams **before** transport admission.
- In [server/src/controllers/responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L644):
  ```javascript
  const fileStream = item.file.path && fs.existsSync(item.file.path)
    ? fs.createReadStream(item.file.path)
    : ...;
  ```
- `fs.createReadStream` is executed immediately before calling `storageService.uploadFile()`.
- Inside `StorageService.uploadFile()` ([StorageService.js:351](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L351)), `executeStreamUpload` pipes `sourceStream.pipe(transform)` and invokes `s3Provider.uploadFile`.
- If all 50 S3 HTTP sockets are busy, the command is enqueued in the transport socket pool **while the source stream is already open**.

---

### 9. File Descriptor Retention in Socket Pool
**Finding**: **YES**, file descriptors are retained while waiting in the socket pool.
- Node's `fs.createReadStream` opens a system file descriptor (`fd`) to `/tmp/upload-<uuid>.tmp`.
- Because the stream is created prior to S3 dispatch, the `fd` remains open throughout the entire queue wait duration in `agent.requests`.
- If 100 concurrent requests each have an active file upload, 50 will be transmitting on active sockets and 50 will be waiting in the socket queue, with all 100 holding open file descriptors.

---

### 10. Buffer and Large Object Retention
**Finding**: **No large in-memory buffers are retained**; bounded stream chunks only (~64 KB).
- Multer uses `diskStorage` ([server/src/routes/responseRoutes.js:279-294](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L279-L294)), buffering uploads directly to `/tmp` rather than retaining buffers in RAM (`memoryStorage` is NOT used).
- `HashingByteCounterTransform` ([server/src/services/StorageService.js:39](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L39)) specifies `highWaterMark: 64 * 1024` (64 KB).
- When a stream is piped while waiting in the socket queue, `sourceStream` reads up to 64 KB into the transform buffer and pauses due to stream backpressure until the downstream S3 HTTP client begins reading chunks.
- Memory overhead per queued upload is thus bounded to ~64 KB plus Node stream object overhead, avoiding heap exhaustion from 5 MB file payloads.

---

### 11. Resource Release on Rejection or Queue Abort
**Finding**: Resources are released cleanly under all abort and error paths.
- **Multer Rejection**: `createMultipartUploadHandler` ([responseRoutes.js:314-340](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L314-L340)) registers `aborted` and `close` listeners and an error handler that immediately invoke `cleanupRequestTempFiles(req)`, unlinking all tracked temporary files from disk.
- **Client Disconnect During Upload**: `submitResponse` ([responseController.js:601-609](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L601-L609)) listens for `req.on('close')` and triggers `uploadAbortController.abort()`.
- **Stream Cleanup**: In `executeStreamUpload` ([StorageService.js:131-166](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L131-L166)), the `finally` block executes `destroyAll()`, destroying `sourceStream` and `transform`, which closes the underlying file descriptor (`fd.close()`).
- **S3 Timeout**: `createCancelableTimeoutSignal` in `S3StorageProvider.js:24-55` triggers after `S3_UPLOAD_TIMEOUT_MS` (30s), aborting the SDK command and invoking `destroyAll()` in `executeStreamUpload`.
- **Disk Cleanup**: The `finally` block of `submitResponse` ([responseController.js:1060](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L1060)) unconditionally calls `cleanupRequestTempFiles(req)`.
- **Orphan Prevention**: Uncommitted S3 keys are deleted via `SubmissionReservationManager.release()` ([responseController.js:943-955](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L943-L955)).

---

### 12. Concurrent Node.js Processes in Production / Cluster Mode
**Finding**: Exactly **ONE** process.
- The Node.js `cluster` module is **not** imported or utilized in `server/src/`.
- [server/Dockerfile](file:///Users/anurag/Developer/paperless/server/Dockerfile#L14) specifies `CMD ["node", "src/server.js"]` (single Node.js process).
- [docker-compose.yml](file:///Users/anurag/Developer/paperless/docker-compose.yml#L95-L97) specifies:
  ```yaml
  deploy:
    mode: replicated
    replicas: 1
  ```
- [server/src/services/instanceLeaseService.js](file:///Users/anurag/Developer/paperless/server/src/services/instanceLeaseService.js#L4-L100) enforces a distributed single-instance singleton lease (`INSTANCE_LEASE_SINGLETON_ID`). If a secondary container or process starts, it cannot acquire the lease and is fenced (`INSTANCE_FENCED` 503).

---

### 13. Concurrency Multiplication Across Workers / Containers
**Finding**:
- **Production Deployment**: **NO multiplication**. The single-instance deployment lease ensures that only 1 container / 1 process actively processes uploads at any time (multiplier = 1).
- **Hypothetical Multi-Container Deployment**: If the instance lease were removed and multiple containers were placed behind a round-robin load balancer, effective concurrency would multiply by the number of containers $N$ ($N \times 50$ S3 sockets), because rate limits and connection pools are process-local.

---

### 14. Number of S3 Clients Created Per Process
**Finding**: Exactly **ONE** S3 client.
- In [server/src/services/S3StorageProvider.js](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L80-L88), `new S3Client(...)` is instantiated inside `S3StorageProvider.init()`.
- `S3StorageProvider.js` exports an ES module singleton at line 860:
  ```javascript
  export default new S3StorageProvider();
  ```
- `StorageService.js` imports this singleton at line 13:
  ```javascript
  import s3Provider from './S3StorageProvider.js';
  ```
- No other S3 client instances are created in production code.

---

### 15. S3 Client HTTP Connection Pool Isolation
**Finding**: Each `S3Client` maintains its own separate HTTP connection pool.
- In AWS SDK v3, each `S3Client` initializes an independent `NodeHttpHandler` containing dedicated `http.Agent` and `https.Agent` instances.
- Because Paperless maintains exactly one singleton `S3Client` per process, there is exactly one shared HTTP connection pool of 50 sockets for the entire process.

---

### 16. Multiple Agents or Workers Creating Additional Upload Paths
**Finding**: **NO**.
- Node `worker_threads` are utilized only by progressive login protection (`authWorkerPool.js`) for CPU-bound bcrypt/crypto operations.
- Background services (`reconciliationScheduler`, `recoverAbandonedFormDeletions`) perform only deletions and metadata checks.
- No other agent, worker thread, or process creates upload paths.

---

### 17. Ingress Middleware Bypass Paths
**Finding**:
- **Unit and Integration Tests**: Test files directly import `storageService` or `s3Provider` and invoke `uploadFile()` or `uploadBuffer()`, completely bypassing Express middleware (rate limiting, Multer, `quiescenceGate`, `ingressGate`).
- **Internal Admin Endpoints**: `/api/admin/quiescence` bypasses `ingressGate` ([ingressGate.js:78-91](file:///Users/anurag/Developer/paperless/server/src/middleware/ingressGate.js#L78-L91)) and `quiescenceGate` ([quiescenceGate.js:535](file:///Users/anurag/Developer/paperless/server/src/middleware/quiescenceGate.js#L535)), but contains **no upload operations**.
- **Production Code**: **Zero bypasses**. There are no background reconcilers, event listeners, or cron tasks that invoke `StorageService.uploadFile()`. Every upload in production originates from `POST /api/responses/:formId`.

---

### 18. Limits Enforced on Direct Service Callers
**Finding**:
If a direct service caller (e.g. test fixture or programmatic caller) invokes `StorageService.uploadFile()`:
- **Enforced**:
  - Quiescence mutation barrier (`assertStorageMutationAllowed` in [StorageService.js:213-251](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L213-L251)).
  - Single-instance lease validation (`isInstanceLeaseValid()`).
  - Max upload file size (`HashingByteCounterTransform` / `DEFAULT_MAX_UPLOAD_SIZE = 10MB`).
  - Transport socket pool limit (`maxSockets: 50`).
- **Bypassed / Not Enforced**:
  - IP rate limiting (`submissionLimiter`).
  - Multer part/file count limits.
  - Form status validation (`preValidateSubmissionForm`).
  - Submission reservation mutual exclusion (`SubmissionReservationManager.acquire()`).

---

### 19. Background Jobs Uploading Concurrently With HTTP Requests
**Finding**: **NO background jobs upload files.**
- `reconciliationScheduler` ([server/src/services/storageReconciliationService.js](file:///Users/anurag/Developer/paperless/server/src/services/storageReconciliationService.js)) performs only `HeadObjectCommand`, `ListObjectsV2Command`, and `DeleteObjectCommand` / `DeleteObjectsCommand`.
- `prefixSweepService` ([server/src/services/prefixSweepService.js](file:///Users/anurag/Developer/paperless/server/src/services/prefixSweepService.js)) performs only `ListObjectsV2Command` and `deleteFile`.
- `recoverAbandonedFormDeletions` in `formController.js` performs only `DeleteObjectsCommand`.
- `SubmissionReservationManager.performStagingCleanup` performs only `deleteFile` / `deleteFiles`.
- **Note on Resource Contention**: Although background jobs do not issue PUT/upload requests, their GET/HEAD/DELETE commands share the same 50-socket S3 HTTP connection pool with active uploads.

---

### 20. Actual Enforced Maximum Upload Concurrency
**Finding**:
- **Application Level**: **None (Unconstrained)**. There is zero admission queuing or concurrency throttling in the Node.js application layer.
- **Transport Level**: **50 concurrent active sockets** to S3, enforced by `@smithy/node-http-handler` default `maxSockets = 50`.
- **Deployment Level**: **50 concurrent active sockets** across the entire deployment, bounded by the single-instance deployment lease.

---

## Architectural Vulnerability Analysis: Unbounded Ingress Queueing

While transport-level `maxSockets: 50` prevents S3 network saturation, the absence of application-level admission control creates a specific resource vulnerability under burst traffic:

```
[ Incoming Submissions ]
          │ (Unbounded HTTP Requests across distinct IPs)
          ▼
   [ Multer Engine ]  ──► Writes N × 5MB .tmp files to /tmp disk
          │
          ▼
 [ submitResponse() ] ──► Opens N file descriptors (fs.createReadStream)
          │
          ▼
[ StorageService ]   ──► Pipes N streams to HashingByteCounterTransform
          │
          ▼
 [ S3 PutObject ]    ──► Dispatches N commands to AWS S3Client
          │
          ├──► Active Sockets 1..50 (Transmitting to S3)
          └──► Queued Commands 51..N (Waiting in agent.requests[targetHost])
                   ├── Holding Open File Descriptors (fd)
                   ├── Holding ~64 KB Stream Buffers
                   └── Awaiting S3_UPLOAD_TIMEOUT_MS (30s)
```

### Risk Factors:
1. **File Descriptor Exhaustion (`EMFILE` / `ENFILE`)**: If 1,000 concurrent submissions arrive from different IPs, Multer writes 1,000 temp files and `submitResponse` opens 1,000 read streams simultaneously. If the OS limit (`ulimit -n`, typically 1024) is exceeded, file descriptor creation throws `EMFILE`.
2. **Disk Space Saturation**: Multer writes all files to `/tmp` before entering the controller. 200 concurrent 5 MB uploads consume 1 GB of `/tmp` disk space.
3. **Queue Timeout Cascades**: Requests queued behind 50 long-running uploads may exceed `S3_UPLOAD_TIMEOUT_MS` (30s) while waiting for an available socket, leading to client timeouts and rollback compensations.

---

## Verification & Proof Citations

| Proof Obligation | File Citation | Key Logic |
| :--- | :--- | :--- |
| **No App Concurrency Semaphore** | [server/src/middleware/quiescenceGate.js:691](file:///Users/anurag/Developer/paperless/server/src/middleware/quiescenceGate.js#L691) | `inFlightMutationCount++` tracks count for quiescence drain without bounds checking. |
| **No Concurrency Cap on Reservations** | [server/src/utils/submissionReservationManager.js:80-92](file:///Users/anurag/Developer/paperless/server/src/utils/submissionReservationManager.js#L80-L92) | `$inc: { activeSubmissions: 1 }` without ceiling filter `{ activeSubmissions: { $lt: MAX } }`. |
| **Transport maxSockets = 50** | `server/node_modules/@smithy/node-http-handler/dist-es/node-http-handler.js:223` | `const maxSockets = 50; return new node_https.Agent({ keepAlive, maxSockets, ... });` |
| **Single-Instance Deployment Lease** | [server/src/services/instanceLeaseService.js:72-100](file:///Users/anurag/Developer/paperless/server/src/services/instanceLeaseService.js#L72-L100) | Enforces single active instance (`INSTANCE_LEASE_SINGLETON_ID`); blocks cluster scaling. |
| **Sequential Per-Request Uploads** | [server/src/controllers/responseController.js:634-664](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L634-L664) | `for (const item of filesToUpload)` with `await storageService.uploadFile(...)`. |
| **Stream Opened Before S3 Admission** | [server/src/controllers/responseController.js:644](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L644) | `fs.createReadStream` called prior to S3 dispatch. |
| **Disk Storage for Uploads** | [server/src/routes/responseRoutes.js:279-294](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L279-L294) | `multer.diskStorage` writes to `os.tmpdir()`. |
| **Clean Resource Teardown** | [server/src/controllers/responseController.js:1059-1061](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L1059-L1061) | `finally { cleanupRequestTempFiles(req); }` unlinks disk files. |

---

## Conclusion
Paperless relies entirely on transport-level socket pooling (`maxSockets: 50`) and single-instance deployment lease fencing to limit concurrent S3 interactions. It does not enforce application-level admission control on file uploads.
