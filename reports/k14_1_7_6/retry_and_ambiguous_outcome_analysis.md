# Phase 2D.1K.14.1.7.6: Deliverable 10 — Retry & Ambiguous Outcome Analysis

## 1. Non-Replayability of Consumed Streams

In Node.js, once a `Readable` stream has been consumed or destroyed:
- Its internal state (`_readableState.ended = true` or `destroyed = true`) is terminal.
- The stream cannot be rewound, reset, or re-piped. Attempting to pipe an exhausted stream emits 0 bytes or throws `ERR_STREAM_DESTROYED`.

### SDK Retry Suppression
`@aws-sdk/client-s3` automatically disables automatic retries for streaming payloads in `@smithy/core`:
```javascript
if (isRequest && isStreamingPayload(request)) {
  // logs warning and throws without retrying
}
```
Furthermore, `S3StorageProvider.js:79` explicitly configures `maxAttempts: 1`. This prevents uncoordinated internal SDK retries that would silently send empty or truncated streams to S3.

## 2. Application-Level Retry Mechanics

When an upload fails or times out, the application must execute an application-level retry:
1. **Re-Open Source**: Call `fs.createReadStream(path)` to obtain a brand-new file descriptor and readable stream.
2. **Fresh Transform**: Instantiate a new `HashingByteCounterTransform` with fresh cryptographic and byte-counting state.
3. **Fresh Attempt Identity**: Generate a new `operationId` (UUID) and attempt-scoped S3 key.
4. **Isolated Journal Record**: Persist a fresh `DISPATCHED` record. The previous failed/ambiguous attempt cannot overwrite, confirm, or corrupt the new attempt.

## 3. Representation of Ambiguous Remote Outcomes

In distributed systems, a network timeout, socket reset, or client abort during an HTTP `PutObjectCommand` does **not** prove that the remote S3 server did not receive and write the object (the Cancellation Fallacy).

When an error occurs during `s3Provider.uploadFile()`:
- `StorageService.uploadFile` catches the exception.
- It transitions the write-ahead journal record to:
  ```javascript
  {
    status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
    quarantinedUntil: new Date(Date.now() + 40000), // 40-second cooling-off quarantine
    errorDetails: `${err.name}: ${err.message}`
  }
  ```
- The operation fails closed and throws the error to the caller.
- `StorageReconciliationService` resolves ambiguous records asynchronously:
  - Validates that `quarantinedUntil` has elapsed.
  - Probes S3 with dual HEAD checks.
  - If a committed `Response` references the object, heals to `CONFIRMED`.
  - If an active `SubmissionReservation` exists, extends quarantine.
  - If unreferenced and mature, safely deletes the orphaned S3 object under lease fencing and marks `COMPENSATED`.
