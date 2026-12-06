# Phase 2D.1K.14.1.7.6.4 — Temporary File Lifecycle and Cleanup Audit

## 1. Executive Summary

This report evaluates the lifecycle, tracking, unlinking, and failure cleanup of temporary files written by Multer to `/tmp`.

The audit confirms that temporary files are deterministically cleaned across all operational outcomes:
1. **Successful Submissions**: Cleaned in `submitResponse` controller outer `finally` block via `cleanupRequestTempFiles(req)` (`server/src/controllers/responseController.js:1121`).
2. **Controller Failures**: Cleaned in outer `finally` block and global `errorHandler.js:87`.
3. **Storage Failures**: Cleaned in outer `finally` block after journal ambiguity marking.
4. **Ingress Multer Errors**: Cleaned in `createMultipartUploadHandler` (`server/src/routes/responseRoutes.js:321-347`).
5. **Admission Rejections**: Zero temporary files created (rejection precedes Multer).
6. **Process Crashes**: Residuals are isolated in a volatile in-memory `tmpfs` and automatically vaporize upon container restart.

---

## 2. Ingress Temporary File Creation & Tracking

In `server/src/routes/responseRoutes.js:286-301`:
```javascript
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    // Generate opaque unique filename to prevent path traversal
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

### Key Invariants:
- **Opaque UUID Naming**: Every file is assigned an unpredictable UUID (`upload-${UUID}.tmp`), eliminating race conditions and collisions between concurrent uploads.
- **Request-Scoped Tracking**: Every path is tracked in `req._trackedTempFiles` (a `Set` of strings) in addition to `req.files`.

---

## 3. End-to-End Cleanup Mechanisms

### 3.1 Multer Ingress Middleware Cleanup
In `server/src/routes/responseRoutes.js:320-350`:
- If Multer throws an error (`LIMIT_FILE_SIZE`, `LIMIT_FILE_COUNT`, etc.), or if the client connection closes prematurely while Multer is parsing (`req.on('close')`), `cleanupRequestTempFiles(req)` is invoked synchronously.
- Truncated files written to `/tmp` before the limit violation are immediately unlinked from disk before returning an HTTP 400 response.

### 3.2 Controller Outer `finally` Block Cleanup
In `server/src/controllers/responseController.js:1115-1130`:
```javascript
} finally {
  // Guaranteed permit release
  if (localUploadPermit) {
    localUploadPermit.release();
  }
  // Guaranteed disk cleanup
  cleanupRequestTempFiles(req);
}
```
- The outer `finally` block wraps all validation, database transactions, S3 streaming, and response generation.
- Regardless of whether the request returns HTTP 201, throws an HTTP 400 validation error, throws an HTTP 500 database error, or encounters an S3 network timeout, `cleanupRequestTempFiles(req)` is guaranteed to execute.

---

## 4. Crash Leftovers & Multi-Instance Safety

### 4.1 Abrupt Process Termination (`SIGKILL` / Kernel OOM)
If the Node.js process is terminated abruptly via `SIGKILL`, in-flight temporary files remain on the filesystem:
- Because `/tmp` is configured as a `tmpfs` in `docker-compose.yml:116`, **all files in `/tmp` reside in volatile memory**.
- When the container restarts or reboots, the tmpfs is remounted completely clean. Zero stale files persist across restarts.

### 4.2 Multi-Instance Isolation
In multi-container deployments:
- Each Docker container possesses its own private mount namespace for `/tmp`.
- No shared volume is used for temporary uploads.
- Containers cannot read or delete each other's temporary files.
- No unsafe blanket `rm -rf /tmp/...` sweep exists on application boot.

---

## 5. Audit Verification Matrix

| Failure Mode | Cleanup Trigger | Cleanup Method | Residual Risk |
| :--- | :--- | :--- | :--- |
| File size exceeds 5 MB | Multer limit error | Synchronous unlink | Zero |
| Client disconnects mid-stream | `req.on('close')` in Multer | Synchronous unlink | Zero |
| S3 network timeout | Controller `finally` | Synchronous unlink | Zero |
| Admission queue full (429) | Precedes Multer | No files created | Zero |
| Quiescence drain rejection (503) | Precedes Multer | No files created | Zero |
| Database commit error | Controller `finally` | Synchronous unlink | Zero |
| Process abrupt crash (`SIGKILL`) | Docker container restart | Tmpfs vaporization | Zero |
