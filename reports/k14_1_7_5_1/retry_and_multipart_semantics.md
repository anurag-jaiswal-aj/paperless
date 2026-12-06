# Phase 2D.1K.14.1.7.5.1: Deliverable 8 — SDK, Retry & Multipart Semantics Analysis

## 1. AWS SDK Client Configuration & Retries

In [server/src/services/S3StorageProvider.js:79-88](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L79-L88):
```javascript
const maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1;
this.client = new S3Client({
  region: this.region,
  credentials: {
    accessKeyId: this.accessKeyId,
    secretAccessKey: this.secretAccessKey
  },
  maxAttempts,
  ...(this.endpoint ? { endpoint: this.endpoint, forcePathStyle: true } : {})
});
```

### Analysis:
1. **Default Retry Setting**: `maxAttempts` defaults to `1` (fail-fast without internal SDK retries).
2. **Replayability of Consumed Payload**:
   Because `StorageService.uploadFile()` passes a contiguous in-memory `Buffer` to `s3Provider.uploadFile()` (rather than an ephemeral `Readable` stream), if `maxAttempts > 1` is configured, the AWS SDK's HTTP client can replay the request body without stream exhaustion.
3. **Absence of Hashing Drift Across Retries**:
   The SHA-256 digest `payloadHash` is computed once during `normalizePayload()` prior to passing `buffer` to S3. Even if the SDK retries the HTTP `PUT`, the bytes in `buffer` and the pre-computed `payloadHash` remain completely identical.
4. **Failure Propagation & Quarantine**:
   If all attempts fail, `this.client.send(command)` rejects. `StorageService.js:168-192` catches the error and marks the `StorageJournal` record `AMBIGUOUS` with a 40-second cooling-off quarantine.

---

## 2. Multipart Upload Semantics

1. **Absence of Multipart Upload Implementation**:
   `@aws-sdk/lib-storage` is not installed, and no multipart commands (`CreateMultipartUpload`, `UploadPart`, `CompleteMultipartUpload`, `AbortMultipartUpload`) exist anywhere in the codebase.
2. **Implications**:
   - There are no orphaned multipart part buffers in memory.
   - There is no multipart chunk concurrency multiplying memory usage.
   - All uploads are atomic single-request `PutObjectCommand` operations.
