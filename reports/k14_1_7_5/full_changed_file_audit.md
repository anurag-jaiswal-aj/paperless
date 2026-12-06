# Phase 2D.1K.14.1.7.5: Deliverable 14 — Full Changed File Audit

## 1. Overview of Modified Files

To remediate Finding CF-01 (Single-Read Upload Stream Remediation), modifications were strictly limited to three files:
1. `server/src/services/StorageService.js` (Tracked)
2. `server/src/controllers/responseController.js` (Tracked)
3. `server/src/controllers/uploadToctouAndProvenance.test.js` (Untracked New Adversarial Test Suite)

Zero modifications were made to `PROJECT_CONTEXT_HANDOVER.md`, `package.json`, or any git configuration.

---

## 2. File-by-File Detailed Audit

### File 1: `server/src/services/StorageService.js`
- **Location**: Step 5 in `uploadFile()` (lines 280-305).
- **Previous State**:
  - `StorageJournal.updateOne({ operationId }, { $set: { status: CONFIRMED, etag } })`
  - Always returned string `returnKey`.
- **New State**:
  - `StorageJournal.updateOne({ operationId }, { $set: { status: CONFIRMED, etag, payloadSize, payloadHash } })`
  - Atomically records computed stream size and SHA-256 hash when confirming the upload journal entry.
  - Checks `if (options.returnMetadata)`:
    - If true, returns `{ key: returnKey, payloadSize, payloadHash, etag }`.
    - If false/omitted, returns `returnKey` (string).
- **Security Assessment**:
  - Guarantees write-ahead and confirmation consistency in `StorageJournal`.
  - Exposes verified metadata directly to callers without secondary disk reads.

---

### File 2: `server/src/controllers/responseController.js`
- **Location**:
  - Lines 125-145: `computeUploadedFileMeta` deprecation.
  - Lines 635-685: `submitResponse` upload loop.
- **Previous State**:
  - `const meta = await computeUploadedFileMeta(item.file);` (Read #1 via `fs.promises.readFile`).
  - `const fileStream = fs.createReadStream(item.file.path);` (Read #2 via stream).
  - Swallowed errors via `fileStream.on('error', () => {});`.
  - Pushed `meta.payloadSize` and `meta.payloadHash` from Read #1 into `stagedFiles`.
  - Passed `meta.payloadSize` and `meta.payloadHash` to `copyFile()` and canonical answers.
- **New State**:
  - Deprecated `computeUploadedFileMeta` and removed it from `submitResponse`.
  - Opened `fileStream = fs.createReadStream(item.file.path)` once.
  - Removed error-swallowing listener, allowing stream errors to cleanly fail closed.
  - Called `storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, { ..., returnMetadata: true })`.
  - Extracted verified `payloadSize` and `payloadHash` from `uploadResult`.
  - Pushed verified metadata into `stagedFiles`, ensuring `copyFile()` and canonical answers receive the exact bytes consumed during upload.
- **Security Assessment**:
  - Complete elimination of TOCTOU double-read vulnerability.
  - Mathematical identity: $\text{Hashed} \equiv \text{Uploaded} \equiv \text{Copied}$.

---

### File 3: `server/src/controllers/uploadToctouAndProvenance.test.js`
- **Type**: New adversarial verification test suite.
- **Contents**: 8 comprehensive test cases:
  - T01: Single-read disk upload verification via spies on `fs.promises.readFile` and `fs.createReadStream`.
  - T02: Buffer upload size and hash verification.
  - T03: 0-byte upload boundary and controller rejection.
  - T06: Errored source stream fail-closed verification.
  - T07: Destination storage failure and `AMBIGUOUS` quarantine verification.
  - T13: Sequential upload key and hash isolation.
  - T21: Staging upload to CopyObject provenance surviving staging cleanup in `recoveryVerifier.js`.
  - T25: Tampered destination hash failing closed with `JOURNAL_PAYLOAD_HASH_MISMATCH`.
- **Security Assessment**:
  - Directly tests and enforces all guarantees specified by Finding CF-01.
