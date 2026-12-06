# Phase 2D.1K.14.1.7.6.1: Deliverable 12 — Retry & Attempt Identity Analysis

## 1. Non-Replayability of Consumed Node Streams

In Node.js, `Readable` streams cannot be rewound or reset once consumed.
- In `@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js:37`, `isStreamingPayload(request)` detects non-replayable streams and throws immediately on transport errors.
- `S3StorageProvider.js:79` explicitly configures `maxAttempts: 1`, preventing internal SDK retries.

## 2. Application-Level Retry Isolation

When an upload fails:
1. **Fresh Stream**: A subsequent submission retry triggers `responseController.js:644`, which invokes `fs.createReadStream(item.file.path)` at offset 0, creating a brand-new stream handle.
2. **Fresh Hash & Counter**: A new `HashingByteCounterTransform` instance is initialized with zeroed state.
3. **Immutable Keys & Lease Scoping**: Each retry acquires a new `leaseId`, generates a distinct staging key (`staging/forms/${formId}/${leaseId}/${fileId}.${safeExt}`), and assigns a fresh `operationId` (UUID).
4. **Collision Immunity**: Stale attempts cannot overwrite or confirm newer attempts because each attempt uses an isolated, immutable key and unique journal record. Verified by test `T33`.
