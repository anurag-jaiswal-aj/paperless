# Phase 2D.1K.14.1.7.6.2: Deliverable 08 — Pending Request Resource Retention

## 1. Resource Footprint of Queued Requests

When concurrent upload requests exceed the 50-socket transport ceiling ($R > 50$):

1. **Pre-Admission Source Allocation**: In `responseController.js:644–646`:
   ```javascript
   const fileStream = item.file.path && fs.existsSync(item.file.path)
     ? fs.createReadStream(item.file.path)
     : ...
   ```
   The source stream is opened *prior* to `storageService.uploadFile()` acquiring an active S3 HTTP socket.
2. **File Descriptor Retention**: Each pending request holds 1 open read file descriptor pointing to its Multer temporary file in `/tmp/upload-*.tmp`. For $R$ concurrent requests, $R$ file descriptors are held open.
3. **Paused Stream Heap Buffer**: When a pending request enters `agent.requests`, `stream.pipe()` eagerly reads up to the high-water marks ($\approx 216\text{ KiB}$) before backpressure halts the stream.
4. **Multer Disk Spooling**: Multer stores the uploaded payload on host disk in `/tmp` prior to controller invocation ($O(R \times S)$ disk space).

## 2. Abort & Teardown Lifecycle

- If a pending request times out (`S3_UPLOAD_TIMEOUT_MS = 30000ms`) or the client disconnects, `uploadAbortController.abort()` triggers `destroyAll()`.
- Streams are destroyed, file descriptors are released immediately, and Multer temp files are unlinked in `finally` via `cleanupRequestTempFiles(req)`.
- No lingering file descriptors or memory leaks survive aborted or rejected requests.
