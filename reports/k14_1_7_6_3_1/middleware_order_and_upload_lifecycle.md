# Phase 2D.1K.14.1.7.6.3.1 — Middleware Order and Upload Lifecycle Audit

## 1. Executive Summary

This report evaluates Critical Issue A: the architectural positioning, sequence, and enforcement of the upload admission control layer in relation to ingress multipart body parsing, temporary disk allocation, controller execution, and remote storage transport.

An adversarial investigation was conducted across `server/src/routes/responseRoutes.js`, `server/src/services/uploadAdmissionService.js`, `server/src/controllers/responseController.js`, and `server/src/services/StorageService.js`. The audit independently verifies that `uploadAdmissionGate` is placed strictly upstream of Multer (`handleMultipartUpload`), establishing an impenetrable boundary that prevents unadmitted requests from spooling multipart payload chunks to temporary disk or exhausting CPU/memory resources during high-concurrency overload.

---

## 2. Ingress Route Architecture & Middleware Chain

### 2.1 Route Definition Analysis
In `server/src/routes/responseRoutes.js`, the primary response submission route is mounted at line 492:

```javascript
// File: server/src/routes/responseRoutes.js:492-503
router.post(
  '/:formId/responses',
  responseSubmitLimiter,
  quiescenceGate,
  formLockGate,
  authOrPublicGate,
  uploadAdmissionGate,       // Line 499: Application-level upload concurrency gate
  handleMultipartUpload,     // Line 500: Multer diskStorage multipart parser
  trackActiveSubmission,
  submitResponse
);
```

### 2.2 Strict Ingress Sequence & State Invariants
The order of operations guarantees fail-fast rejection before allocating any stateful streaming or disk resources:

1. **`responseSubmitLimiter` (Line 494)**: IP/rate-based token bucket check.
2. **`quiescenceGate` (Line 495)**: Verifies that the node is not currently in a graceful drain or termination phase. Returns `503 Service Unavailable` if quiescing.
3. **`formLockGate` (Line 496)**: Verifies form status and schema lock.
4. **`authOrPublicGate` (Line 497)**: Authenticates request credentials or public submission tokens.
5. **`uploadAdmissionGate` (Line 499)**:
   - Evaluates active permit capacity ($P = 50$) and waiting queue capacity ($Q = 100$).
   - If active count $< 50$, acquires an upload permit immediately ($O(1)$) and assigns it to `req.uploadPermit`.
   - If active count $\ge 50$ and queue count $< 100$, enqueues the request in the bounded doubly linked list with a 30-second deadline.
   - If queue count $\ge 100$, rejects immediately with `UploadAdmissionQueueFullError` (`HTTP 503 Service Unavailable`, `Retry-After: 30`).
6. **`handleMultipartUpload` (Line 500)**:
   - Multer middleware configured with `diskStorage`.
   - ONLY invoked if `uploadAdmissionGate` calls `next()`.
   - Streams multipart body from TCP socket directly into temporary files under `/tmp`.
7. **`trackActiveSubmission` (Line 501)**: Tracks in-flight request telemetry.
8. **`submitResponse` (Line 502)**: Controller parsing, validation, database transactions, and remote object replication.

---

## 3. End-to-End 9-Step Upload Lifecycle

```
[Client] 
   │
   ▼ (1. TCP Accept & HTTP Headers Parsed)
[Express Router: POST /forms/:id/responses]
   │
   ▼ (2. quiescenceGate, formLockGate, authOrPublicGate)
[uploadAdmissionGate (Line 499)]
   │
   ├── [Over Capacity: Queue >= 100] ──► Immediate HTTP 503 (Multer NEVER invoked)
   ├── [Wait in Queue > 30s] ─────────► Timeout HTTP 503 (Multer NEVER invoked)
   │
   ▼ (3. Permit Acquired: req.uploadPermit)
[handleMultipartUpload (Multer, Line 500)]
   │
   ▼ (4. Spooling to disk: max 10 files, 5 MB each -> /tmp/upload-*)
[submitResponse Controller (Line 195)]
   │
   ▼ (5. Adopt Permit into Controller Scope)
   │    localUploadPermit = req.uploadPermit;
   │
   ▼ (6. Staging Upload: StorageService.uploadFile)
   │    Passes uploadPermit: localUploadPermit
   │    Passes stream: fs.createReadStream('/tmp/upload-*')
   │
   ▼ (7. Streaming Pipeline to S3 / MinIO)
   │    HashingByteCounterTransform -> PutObjectCommand
   │
   ▼ (8. Database Ledger Commit & Causal Barrier)
   │    MongoDB Response & StorageJournal updated
   │
   ▼ (9. Completion & Guaranteed Permit Release)
        finally {
          if (localUploadPermit) localUploadPermit.release();
          // Multer temp files unlinked
        }
```

### Step-by-Step Breakdown:

1. **Step 1: Ingress Accept & Routing**: Node.js HTTP parser receives headers. Route matches `/forms/:formId/responses`.
2. **Step 2: Upstream Gates**: Rate limiting, quiescence check, and security barriers are evaluated in pure memory without disk I/O.
3. **Step 3: Admission Arbitration**:
   - `uploadAdmissionService.acquire({ signal, timeoutMs: 30000 })` is invoked.
   - If saturated and rejected, the connection is terminated cleanly before any multipart body bytes are consumed.
   - Multer is completely bypassed.
4. **Step 4: Multipart Ingress Spooling**:
   - Only admitted requests reach Multer.
   - Multer consumes the body stream and writes temporary files to `/tmp`.
   - Bounded by `limits: { fileSize: 5 * 1024 * 1024 }` and `maxCount: 10`.
5. **Step 5: Controller Scope Adoption**:
   - In `server/src/controllers/responseController.js:195`, `localUploadPermit = req.uploadPermit` is anchored in the function's outer scope.
   - This ensures that subsequent errors in validation or database preparation cannot bypass permit release.
6. **Step 6: Storage Service Invocation**:
   - `StorageService.uploadFile()` is invoked with `options.uploadPermit = localUploadPermit`.
   - `StorageService` verifies `options.uploadPermit`, sets `isAdopted: true`, and avoids nested permit acquisition.
7. **Step 7: Pass-Through Streaming to S3**:
   - A single read stream (`fs.createReadStream`) pipes through `HashingByteCounterTransform` directly to S3 `PutObjectCommand`.
   - Bounded memory streaming operates with ~192 KiB to 256 KiB buffer per active stream.
8. **Step 8: Causal Barrier & Journal Mutation**:
   - Journal entry updated with byte count, SHA-256, and storage key.
   - Database transaction commits atomically.
9. **Step 9: Resource Cleanup & Release**:
   - The outer `finally` block in `submitResponse` releases `localUploadPermit`.
   - `UploadAdmissionService` decrements active count and synchronously dispatches the next queued request in FIFO order.
   - Multer temporary files are unlinked from `/tmp`.

---

## 4. Verification of Critical Issue A: Multer Bypass Under Saturation

A common defect in Express upload architectures is placing Multer upstream of admission control:
`app.post('/upload', multer.array(), admissionMiddleware, handler)`

In such flawed architectures:
- 500 concurrent clients uploading 50 MB each will cause Multer to stream 25 GB to disk simultaneously.
- Disk space (`/tmp`) and file descriptors are immediately exhausted, causing catastrophic `ENOSPC` crashes before admission can reject the requests.

**Paperless Verified Architecture (`responseRoutes.js:499-500`)**:
```javascript
uploadAdmissionGate,       // Line 499
handleMultipartUpload,     // Line 500
```

Because `uploadAdmissionGate` precedes `handleMultipartUpload`:
- Any request beyond the 50 active and 100 queue limit receives an immediate HTTP 503 response.
- Multer is never executed for rejected requests.
- Node.js discards the incoming request body without spooling to disk.
- Zero disk bytes are consumed for saturated requests.

---

## 5. Middleware Chain Audit Checklist

| Item | Requirement | Code Location | Status |
| :--- | :--- | :--- | :--- |
| 1 | `uploadAdmissionGate` placed before Multer | `responseRoutes.js:499` vs `line 500` | **VERIFIED** |
| 2 | `quiescenceGate` precedes `uploadAdmissionGate` | `responseRoutes.js:495` vs `line 499` | **VERIFIED** |
| 3 | Queue rejection bypasses Multer | `uploadAdmissionService.js:296` | **VERIFIED** |
| 4 | Queue timeout bypasses Multer | `uploadAdmissionService.js:145` | **VERIFIED** |
| 5 | Permit attached to `req.uploadPermit` | `uploadAdmissionService.js:285` | **VERIFIED** |
| 6 | Controller safely adopts `req.uploadPermit` | `responseController.js:195` | **VERIFIED** |
| 7 | Outer `finally` block releases permit | `responseController.js:842` | **VERIFIED** |
| 8 | Multer unlinks temporary files on failure | `responseController.js:850-865` | **VERIFIED** |

---

## 6. Conclusion

The middleware order in `server/src/routes/responseRoutes.js` strictly conforms to defensive resource-bounding requirements. Critical Issue A is resolved with zero defects: admission control acts as a non-bypassable barrier protecting disk and parser memory from ingress overload.
