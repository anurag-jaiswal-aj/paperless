# Phase 2D.1K.14.1.7.6: Deliverable 14 — Caller Compatibility Audit

## 1. Storage Upload Callers Inventory

An exhaustive codebase inspection of all callers invoking `storageService.uploadFile()` and related storage APIs was performed.

### 1.1 `responseController.js` (Form Submission Route)
- **Invocation**: `storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, { formId, reservationLeaseId, abortSignal, returnMetadata: true })`
- **Input Type**: `Readable` stream created via `fs.createReadStream(item.file.path)`.
- **Returned Contract**: Receives `{ key, payloadSize, payloadHash, etag }`.
- **Status**: Fully compatible. Staging upload now streams directly to S3 with bounded memory. `payloadSize` and `payloadHash` are passed to `copyFile` for canonical promotion.

### 1.2 Direct Buffer Callers
- **Invocation**: `storageService.uploadFile(buffer, path, mimeType, options)`
- **Input Type**: In-memory `Buffer` (e.g. synthetic test uploads, generated PDFs).
- **Status**: Fully compatible. Direct Buffer callers bypass stream transforms, compute hash and size immediately, enforce `maxBytes`, and execute `s3Provider.uploadFile` without regressions.

### 1.3 `StorageService.copyFile`
- **Invocation**: `storageService.copyFile(sourceKey, destinationKey, { payloadSize, payloadHash, ... })`
- **Status**: Fully compatible. Preserves verified size and SHA-256 across staging-to-canonical copy. Recovery verifier Stage D confirms canonical objects against MinIO inventory even after staging cleanup.

### 1.4 `normalizePayload` Utility
- **Exported Function**: Preserved for backward compatibility.
- **Status**: Supports Buffer, string, and streams cleanly. No production streaming upload path relies on `normalizePayload`, preventing accidental whole-file buffering.
