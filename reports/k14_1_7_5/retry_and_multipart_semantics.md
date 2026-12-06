# Retry and Multipart Semantics — Phase 2D.1K.14.1.7.5

## 1. SDK-Level Internal Retries vs. Consumed Streams

1. **AWS SDK v3 Default Retry Behavior:**
   - In `S3StorageProvider.js`, `maxAttempts` is configured as:
     ```javascript
     const maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1;
     ```
     By default, `maxAttempts = 1`, disabling internal SDK retries.
2. **Stream Replay Hazards (Proof Obligation PO-06):**
   - If an SDK or application retries an HTTP request with an already-consumed Node.js `Readable` stream, the second request sends 0 bytes (empty stream), causing S3 to write an empty object or corrupt file.
   - **Resolution Policy:**
     - The application never passes an already-consumed stream into a retry.
     - Any retry attempt must open a fresh `fs.createReadStream(path)` and instantiate a brand-new `SinglePassStreamHasher`.
     - In buffer mode, `Buffer` is replayable because buffers are immutable in-memory byte sequences.

## 2. Multipart Upload Considerations

1. **Current Production Thresholds:**
   - Production file size limits in `responseRoutes.js` enforce maximum upload sizes (e.g. 50MB).
   - Standard single `PutObjectCommand` handles payloads up to 5 GB.
2. **Multipart Failure Safety:**
   - For any multipart upload scenario, parts are committed only upon `CompleteMultipartUploadCommand`.
   - If a failure occurs before completion, the multipart upload is aborted via `AbortMultipartUploadCommand`, preventing orphan parts from persisting.
   - The single-pass hash observer accumulates the composite SHA-256 over all transmitted chunks, ensuring the final digest matches the entire aggregated file body.
