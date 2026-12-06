# Phase 2D.1K.14.1.7.5.1: Deliverable 15 — Full Diff & Architecture Review

## 1. Scope of Modifications Reviewed

The changes reviewed in this independent audit encompass:
1. `server/src/services/StorageService.js` (Tracked)
2. `server/src/controllers/responseController.js` (Tracked)
3. `server/src/controllers/uploadToctouAndProvenance.test.js` (Untracked)

---

## 2. Line-by-Line Diff Breakdown

### A. `server/src/services/StorageService.js`
- **Lines 20–52**: Introduced `export const normalizePayload = async (filePayload)`.
  - Intended purpose: Unify payload handling across Buffers, Streams, and Strings, calculating `payloadSize` and SHA-256 `payloadHash` on the fly.
  - Actual implementation: Drains readable streams via `for await (const chunk of filePayload)`, appends every chunk to an array `chunks.push(buf)`, and calls `Buffer.concat(chunks)`.
  - Impact: Whole-file buffering in memory; eliminates streaming to S3.
- **Line 130**: `const { buffer, payloadSize, payloadHash } = await normalizePayload(fileBuffer);`.
  - Invoked at the very beginning of `uploadFile()`.
- **Line 160**: `s3Result = await s3Provider.uploadFile(buffer, path, mimeType, ...)`.
  - Hands the monolithic `Buffer` to the S3 provider.
- **Lines 281–285**: Updates `StorageJournal` status to `CONFIRMED` with `payloadSize` and `payloadHash`.
- **Lines 296–304**: Returns `{ key, payloadSize, payloadHash, etag }` if `options.returnMetadata: true`.

### B. `server/src/controllers/responseController.js`
- **Lines 125–175**: Marked `computeUploadedFileMeta` as `@deprecated` and removed it from `submitResponse`.
- **Lines 644–646**: Opens a single read stream:
  ```javascript
  const fileStream = item.file.path && fs.existsSync(item.file.path)
    ? fs.createReadStream(item.file.path)
    : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
  ```
- **Line 647**: Removed `fileStream.on('error', () => {})` which previously swallowed stream errors.
- **Lines 659–664**: Passes `fileStream` into `storageService.uploadFile(fileStream, ..., { returnMetadata: true })`.
- **Lines 675–685**: Directly consumes `uploadResult.payloadSize` and `uploadResult.payloadHash` without secondary disk reads.
- **Lines 720–728**: Forwards verified metadata to `storageService.copyFile()`.

### C. `server/src/controllers/uploadToctouAndProvenance.test.js`
- Added 8 test cases verifying single-read guarantees, buffer uploads, 0-byte boundaries, stream errors, S3 failures, sequential uploads, CopyObject provenance, and corrupt hash fail-closed handling.

---

## 3. Discrepancy Between Implementation Report and Actual Code

- **Claim in K.14.1.7.5 Report**:
  "Single-Pass Cryptographic Stream: Incremental chunk hashing during upload stream pass-through."
- **Reality in Source Code**:
  `normalizePayload()` consumes the entire stream into an array and concatenates it into a `Buffer` *before* the upload to S3 begins. No streaming pass-through to S3 exists.
