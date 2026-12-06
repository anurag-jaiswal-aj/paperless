# Phase 2D.1K.14.1.7.6: Deliverable 17 — Full Diff Review

## 1. Diff Summary Across Tracked Production Files

Only three files were modified to implement true pass-through streaming remediation:
1. `server/src/services/StorageService.js`:
   - Added `DEFAULT_MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10 MB`.
   - Added `HashingByteCounterTransform` subclassing `stream.Transform` with in-flight SHA-256 updating, byte counting, fail-closed `LIMIT_FILE_SIZE` enforcement, and metadata getter.
   - Added `executeStreamUpload` lifecycle bridge to couple abort signals and stream destruction across source, transform, and S3 request.
   - Refactored `uploadFile` to route stream payloads directly through `HashingByteCounterTransform` into `s3Provider.uploadFile`, decoupling write-ahead `DISPATCHED` journal metadata from final `CONFIRMED` metadata.
   - Preserved backward compatibility for Buffer and string payloads.
2. `server/src/services/S3StorageProvider.js`:
   - Updated mock upload handling (`this.isMock`) to actively drain incoming `Readable` / `Transform` stream payloads so stream finalizers execute in test environments, replacing premature stream destruction.
3. `server/src/models/storageJournal.js`:
   - Enhanced `StorageJournal.confirmOperation` static CAS helper to accept optional `payloadSize` and `payloadHash` parameters for atomic CAS updates.
4. `server/src/controllers/uploadToctouAndProvenance.test.js`:
   - Added 5 adversarial streaming tests:
     - `T30`: Pass-through streaming without whole-file `Buffer.concat` accumulation.
     - `T31`: Fail-closed `maxSizeBytes` enforcement (`LIMIT_FILE_SIZE`).
     - `T32`: Downstream backpressure flow control assertion.
     - `T33`: Non-replayable consumed stream and fresh retry isolation.
     - `T34`: Constant memory bounded streaming for multi-megabyte payloads.

## 2. Invariant Checklist

- [x] No `chunks.push()` accumulation in the streaming upload path.
- [x] No `Buffer.concat()` on stream payloads.
- [x] No whole-file memory buffering.
- [x] Backpressure naturally propagates via stream piping.
- [x] Fail-closed internal byte ceiling enforced.
- [x] Cryptographic byte identity strictly preserved ($\text{Hashed} \equiv \text{Uploaded}$).
- [x] StorageJournal write-ahead integrity preserved.
- [x] Recovery verifier strictly maintained without regressions.
