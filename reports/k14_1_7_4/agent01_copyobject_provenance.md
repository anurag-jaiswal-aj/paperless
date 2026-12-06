# Phase 2D.1K.14.1.7.4 — Agent A: CopyObject Production Provenance Specialist Audit Report

**Document ID:** `reports/k14_1_7_4/agent01_copyobject_provenance.md`  
**Phase:** Phase 2D.1K.14.1.7.4 (Production Provenance, Cryptographic Integrity, and Cross-Store Closure)  
**Specialist Role:** Agent A: CopyObject Production Provenance Specialist  
**Execution Mode:** Strictly Read-Only (Zero modifications to shared production files or tests; zero git commands)  
**Audit Timestamp:** 2026-11-25T11:30:00+05:30  
**Target Codebase Baseline:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Inspected Components:**
- `server/src/controllers/responseController.js`
- `server/src/services/StorageService.js`
- `server/src/models/storageJournal.js`
- `server/src/models/response.js`
- `server/src/utils/submissionReservationManager.js`
- `server/src/utils/recoveryVerifier.js`
- `server/src/utils/recoveryVerifier.test.js`
- `server/src/controllers/storageJournalIntegration.test.js`
- `server/src/tests/causalFence/publicationIdentity.test.js`

---

## 1. Executive Summary & Defect Topology

### 1.1 The Production Defect
In `server/src/controllers/responseController.js:643-649`, the production invocation of `storageService.copyFile()` promotes form response file attachments from their temporary reservation staging namespace (`staging/forms/:formId/:leaseId/:fileId.:ext`) to their permanent canonical namespace (`forms/:formId/responses/:fileId.:ext`):

```javascript
// server/src/controllers/responseController.js:643-649 (AS CURRENTLY IMPLEMENTED)
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```

**The Defect:** The caller completely omits `payloadSize` and `payloadHash`. While `StorageService.copyFile()` is structurally capable of accepting and recording these fields in `StorageJournal.create()` (lines 260–281 of `StorageService.js`), caller omission causes both fields to default to `null` in the resulting `storage_operations` journal document.

### 1.2 Downstream Recovery Verifier Catastrophe
The omission of `payloadSize` and `payloadHash` on promoted `CopyObject` records interacts fatally with post-commit staging cleanup. The sequence of events in production is:

1. **Staged Upload:** File bytes are uploaded to `staged.stagingKey` (`PutObject`), where `StorageService.uploadFile()` records `payloadSize` and `payloadHash`.
2. **Promotion Copy:** `storageService.copyFile()` copies from `stagingKey` to `finalKey` (`CopyObject`), recording `payloadSize: null` and `payloadHash: null`.
3. **Atomic Commit:** The submission transaction commits in MongoDB, transitioning the `CopyObject` journal record to `status: 'COMMITTED'`.
4. **Staging Cleanup:** Post-commit task `SubmissionReservationManager.performStagingCleanup(leaseId, formId)` purges the staging object (`stagingKey`) from S3/MinIO storage.
5. **Offline Recovery Verification:** When `verifyRecoverySet()` runs (`server/src/utils/recoveryVerifier.js:1214–1249`), it encounters a committed `CopyObject` record with `payloadSize: null` and `payloadHash: null`.
   - Because metadata is null, the verifier falls back to requiring **relational evidence**: it requires `sourceKey` (`stagingKey`) to exist in the S3 inventory (`inventoryKeysMap.get(j.sourceKey)`).
   - Because `performStagingCleanup()` successfully deleted `stagingKey`, `sourceInvEntry` is absent.
   - The verifier immediately triggers **fail-closed rejection** (Case 51 in `recoveryVerifier.test.js`):
     ```
     [FAIL] JOURNAL_REFERENCE_MISSING_FROM_INVENTORY:
     CopyObject operation "op-..." lacks payload metadata and sourceKey "staging/..." is missing from inventory; cannot verify copy integrity
     ```

### 1.3 Audit Verdict
The Paperless storage architecture was designed with a dual-mode integrity model:
- **Direct PutObject:** Verifiable via self-contained metadata (`payloadSize`, `payloadHash`).
- **Promoted CopyObject:** Verifiable *either* via self-contained metadata (`payloadSize`, `payloadHash`) *or* via relational source preservation.

Because Paperless cleans up staging files post-commit to prevent storage leaks and orphaned garbage, **relational source preservation is not viable**. Consequently, `CopyObject` records **MUST** carry independent, self-contained `payloadSize` and `payloadHash` identical to the staged source. Caller omission in `responseController.js` represents a critical architectural integrity break.

---

## 2. Deep-Dive Technical Investigation (Mission Items 1 to 6)

### 2.1 Trace of Staging Source and Destination Keys (Item 1)
In `server/src/controllers/responseController.js`:
- **Pre-upload File Key Generation (Lines 456–460):**
  ```javascript
  const safeExt = MIME_TO_SAFE_EXT[canonicalMime] || 'bin';
  const fileId = crypto.randomUUID();
  const storageKey = `forms/${form._id}/responses/${fileId}.${safeExt}`;
  filesToUpload.push({ file, question, key: storageKey, fileId, safeExt, canonicalMime });
  ```
- **Staging Key Generation (Lines 582–584):**
  ```javascript
  const stagingKey = `staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}`;
  const finalKey = item.key || `forms/${form._id}/responses/${item.fileId}.${item.safeExt}`;
  ```
- **Key Characteristics:**
  - `sourceKey` (`stagingKey`): Scoped to `staging/forms/:formId/:leaseId/:fileId.:ext`. The inclusion of `leaseId` ensures strict isolation across reservation leases and prevents cross-submission collisions.
  - `destinationKey` (`finalKey`): Scoped to `forms/:formId/responses/:fileId.:ext`. Globally unique UUID v4 naming prevents overwrite collisions and path traversal.
  - In `stagedFiles.push({ item, stagingKey, finalKey })` (line 616), the relationship between `stagingKey` and `finalKey` is captured for promotion.

### 2.2 Identification of File Size Origin (Item 2)
The file size is handled in several distinct phases:
1. **Multer Ingestion (`file.size`):**
   - Multer's `diskStorage` engine streams incoming HTTP multipart parts into temporary files in the OS temp directory (`os.tmpdir()`).
   - Multer counts bytes streamed and attaches `file.size` to each `req.files` object.
   - In `responseController.js:391`, `file.size` is checked against `maxSizeBytes`:
     ```javascript
     if (file.size > maxSizeBytes) { /* 400 Bad Request */ }
     ```
2. **Filesystem Reality (`fs.stat` / `fs.promises.stat`):**
   - The file resides at `item.file.path`.
   - `(await fs.promises.stat(item.file.path)).size` yields the physical byte length on disk.
3. **Storage Pipeline Normalization (`StorageService.normalizePayload`):**
   - In `StorageService.js:20–52`, `normalizePayload(filePayload)` accepts Buffer, Stream, or String.
   - For streams (such as `fs.createReadStream(item.file.path)` created in `responseController.js:585`), `normalizePayload` iterates over chunks:
     ```javascript
     for await (const chunk of filePayload) {
       const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
       chunks.push(buf);
       hash.update(buf);
       payloadSize += buf.length;
     }
     ```
   - It computes `payloadSize = buffer.length`.
   - **Conclusion:** While `item.file.size` is recorded by Multer, the authoritative byte length is the exact chunk-accumulated length of the payload uploaded to S3 staging.

### 2.3 Identification of Original SHA-256 Calculation (Item 3)
A critical architectural trap exists in `responseController.js` regarding two completely different "hashes":

1. **The Form Answer Payload Hash (`computePayloadHash`):**
   - Defined in `responseController.js:94–118`:
     ```javascript
     export const computePayloadHash = (answers = []) => {
       const canonical = [...answers].map(a => ...).sort(...);
       return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
     };
     ```
   - Invoked at line 483:
     ```javascript
     const payloadHash = computePayloadHash(candidateAnswersForHash);
     ```
   - **Crucial Distinction:** This is a cryptographic hash of the **JSON-serialized answer metadata** (question IDs, values, original filenames, sizes, MIME types). It is stored on `Response.payloadHash` (line 753) for submission idempotency verification.
   - **IT IS NOT A FILE CONTENT HASH.**
   - If an engineer were to pass `payloadHash` from line 483 into `storageService.copyFile({ payloadHash })`, `StorageJournal.payloadHash` would store the hash of the JSON answers array. During recovery verification, `recoveryVerifier.js:1204` would compare this JSON hash against the S3 object inventory SHA-256 (`invEntry.sha256`) and fail with `JOURNAL_PAYLOAD_HASH_MISMATCH`.

2. **The File Content SHA-256:**
   - Computed inside `StorageService.normalizePayload()`:
     ```javascript
     const hash = crypto.createHash('sha256');
     // updated per byte chunk during stream read
     const payloadHash = hash.digest('hex');
     ```
   - In `StorageService.uploadFile()`, this `payloadHash` is stored in `StorageJournal` for the `PutObject` of `stagingKey`, and sent as S3 user metadata `'payload-hash'`.
   - **The Missing Link:** `storageService.uploadFile()` currently returns only `returnKey` (string). It does NOT return `payloadHash` or `payloadSize` to `responseController.js`.
   - Therefore, `responseController.js` had no local reference to the staged file's content SHA-256 when calling `storageService.copyFile()`.

### 2.4 Verification of SHA-256 Calculation Against Exact Staged Bytes (Item 4)
In `StorageService.uploadFile()`:
- `normalizePayload(filePayload)` consumes the input stream into a single in-memory `Buffer`.
- As chunks arrive, `hash.update(buf)` is called on the exact buffer chunk.
- The concatenated `buffer` is then directly dispatched to `s3Provider.uploadFile(buffer, path, ...)`.
- Therefore, the SHA-256 generated by `normalizePayload` is mathematically guaranteed to reflect the **exact bytes uploaded to S3 staging**.

### 2.5 Invariance Against Intermediate File Mutation (TOCTOU) (Item 5)
Could the file change between hashing and staging upload?
- **Separate Read Vulnerability (TOCTOU):** If `responseController.js` were to compute the SHA-256 by opening a read stream to `item.file.path`, and subsequently open a *second* read stream to pass to `storageService.uploadFile()`, a time-of-check to time-of-use (TOCTOU) race condition exists. A rogue process or system cleaner with access to `/tmp` could truncate or modify the file between the two reads.
- **Architectural Solution:** The file must be read **once**:
  - **Method A:** `responseController.js` reads `item.file.path` into memory via `await fs.promises.readFile(item.file.path)`. It computes `payloadSize = buffer.length` and `payloadHash = crypto.createHash('sha256').update(buffer).digest('hex')`. It passes the immutable in-memory `buffer` directly into `storageService.uploadFile(buffer, stagingKey, ...)`. Because `buffer` is an immutable in-memory object, it cannot mutate between hashing and transmission.
  - **Method B:** `storageService.uploadFile()` accepts `options.returnMetadata: true` (or returns `{ key, payloadSize, payloadHash }`), returning the exact size and hash computed during its single-pass stream consumption.
  - **Method A + B (Defense-in-Depth):** Combining both guarantees immutability in memory while supporting mock-resilient fallbacks in unit test environments.

### 2.6 Verification that Hash is Not Recomputed from Mutable/Untrusted Sources (Item 6)
- The SHA-256 must never be derived from:
  1. Client-supplied headers (e.g. `x-amz-checksum-sha256` or `Content-MD5`): Subject to client spoofing.
  2. Answer metadata (`computePayloadHash`): Hashes JSON strings, not binary bytes.
  3. Re-reading `item.file.path` after upload: File may already have been unlinked by Multer cleanup or modified.
- The hash must be derived strictly and exclusively from the bytes ingested into the upload buffer.

---

## 3. Formulating the Exact Architectural Fix (Mission Items 7 to 12)

### 3.1 The Remediation at the Call Site (`responseController.js`) (Item 7)
In `responseController.js:575–671`:
1. Read the uploaded file payload into an in-memory `Buffer` (or capture from `item.file.buffer` if memoryStorage is used).
2. Calculate verified cryptographic metadata:
   - `payloadSize = fileBuffer.length`
   - `payloadHash = crypto.createHash('sha256').update(fileBuffer).digest('hex')`
3. Validate that `payloadSize === item.file.size` to guarantee that no corruption occurred during Multer disk buffering.
4. Pass `fileBuffer` to `storageService.uploadFile()`.
5. Retain `payloadSize` and `payloadHash` in `stagedFiles`:
   ```javascript
   stagedFiles.push({ item, stagingKey, finalKey, payloadSize, payloadHash });
   ```
6. In the promotion loop, supply `payloadSize`, `payloadHash`, and `publicationAttemptId` to `storageService.copyFile()`:
   ```javascript
   await storageService.copyFile(staged.stagingKey, staged.finalKey, {
     formId: form._id,
     reservationLeaseId: leaseId,
     responseId,
     publicationAttemptId,
     payloadSize: staged.payloadSize,
     payloadHash: staged.payloadHash,
     contentType: staged.item.canonicalMime,
     abortSignal: uploadAbortController.signal
   });
   ```

### 3.2 Contextual Identity and Metadata Preservation (Item 8)
All four required provenance coordinates must be preserved throughout the promotion call:
1. `sourceKey`: `staged.stagingKey` (preserves the exact staging artifact path).
2. `destinationKey`: `staged.finalKey` (preserves canonical response key).
3. `responseId`: Pre-generated stable ObjectId (binds storage operation to the response document).
4. `publicationAttemptId`: UUID v4 generated at line 535 (`const publicationAttemptId = crypto.randomUUID();`). Preserves the identity of the specific publication attempt across retries.

#### Schema Enhancement in `storageJournal.js`:
In `server/src/models/storageJournal.js:49–65`, `storageJournalSchema` must include `publicationAttemptId`:
```javascript
publicationAttemptId: {
  type: String,
  default: null,
  index: true
},
```
This ensures MongoDB does not discard `publicationAttemptId` during `StorageJournal.create()` under Mongoose strict schema enforcement.

### 3.3 Verification of StorageService.copyFile() Persistence (Item 9)
In `server/src/services/StorageService.js:253–282`:
- Lines 260–261 currently parse:
  ```javascript
  const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
  const payloadHash = options.payloadHash || null;
  ```
- Line 264 dispatches `StorageJournal.create([ { ... } ])`.
- **Enhancement Required:** `options.publicationAttemptId` must be explicitly passed to `StorageJournal.create`:
  ```javascript
  await StorageJournal.create(
    [
      {
        operationId,
        type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
        bucket,
        sourceKey,
        destinationKey,
        payloadSize,
        payloadHash,
        formId: options.formId || null,
        responseId: options.responseId || null,
        reservationLeaseId: options.reservationLeaseId || null,
        publicationAttemptId: options.publicationAttemptId || null, // <--- PRESERVED
        status: STORAGE_JOURNAL_STATUS.DISPATCHED
      }
    ],
    { session: null }
  );
  ```

### 3.4 Journal Confirmation Update MatchedCount Check (Item 10)
In `StorageService.js:321–341`:
```javascript
if (shouldJournal) {
  try {
    const confRes = await StorageJournal.updateOne(
      { operationId },
      {
        $set: {
          status: STORAGE_JOURNAL_STATUS.CONFIRMED,
          etag: etag || null
        }
      }
    );
    if (confRes.matchedCount === 0) {
      throw new Error(`StorageJournal operation ${operationId} not found to confirm`);
    }
  } catch (journalErr) {
    logger.error('storage.journal_copy_confirmed_failed', {
      operationId,
      error: journalErr.message
    });
    throw journalErr;
  }
}
```
**Verification Finding:** Lines 331–333 already explicitly check `confRes.matchedCount === 0` and throw `Error('StorageJournal operation ... not found to confirm')`. This error is caught and re-thrown on line 339 (`throw journalErr`). This guarantees that if a journal document is unexpectedly deleted or modified concurrently, the operation **fails closed** and prevents unverified promotion.

### 3.5 Fail-Closed Enforcement on Missing or Malformed Metadata (Item 11)
To ensure system-wide integrity, `copyFile()` and `responseController.js` must reject malformed metadata:
- **`payloadSize` Validation:** Must be a finite, non-negative integer (`typeof payloadSize === 'number' && Number.isInteger(payloadSize) && payloadSize >= 0`). Rejects `NaN`, negative numbers, floating-point numbers, and strings.
- **`payloadHash` Validation:** Must be a valid 64-character hexadecimal SHA-256 string (`typeof payloadHash === 'string' && /^[0-9a-f]{64}$/i.test(payloadHash)`). Rejects empty strings, MD5 hashes (32 chars), and arbitrary strings.
- **Fail-Closed Rule:** In `responseController.js`, if any staged file lacks valid `payloadSize` or `payloadHash`, the controller must throw immediately **before** calling `storageService.copyFile()`. Promotion is halted, the transaction is never entered, and the reservation is released.

### 3.6 Inadmissibility of ETag and User Metadata as SHA-256 Substitutes (Item 12)
- **Why S3 ETag Cannot Substitute for SHA-256:**
  1. For single-part PUT operations, S3 ETag is an MD5 digest (32 hex characters). MD5 is cryptographically broken and cannot be matched against SHA-256.
  2. For multipart uploads, S3 ETag is formatted as `"<md5-of-part-md5s>-<part-count>"`. This is an opaque proprietary string with no mathematical relation to the content hash.
  3. For encrypted objects (SSE-KMS, SSE-C), ETag is not an MD5 hash of the plaintext.
  4. S3 `CopyObjectCommand` returns the destination object's ETag in `CopyObjectResult.ETag`, which carries these same limitations.
  5. `recoveryVerifier.js:1203` strictly checks `invEntry.sha256` against `j.payloadHash`. An ETag will never match `invEntry.sha256`.
- **Why S3 User Metadata Cannot Substitute for SHA-256:**
  1. In S3 CopyObject, if `options.metadata` is set, `MetadataDirective: 'REPLACE'` is triggered (see `S3StorageProvider.js:743`), which wipes existing source metadata.
  2. User metadata is unauthenticated and can be dropped or stripped by storage proxies.
- **Conclusion:** Only an independently calculated, byte-level SHA-256 digest provides cryptographically verifiable provenance.

---

## 4. Operational Dynamics & Lifecycle Analysis (Mission Items 13 and 14)

### 4.1 Retry, Idempotency, and Duplicate-Copy Concurrency (Item 13)

```
+--------------------------------------------------------------------------------------------------+
|                                SUBMISSION LIFECYCLE & RETRY DYNAMICS                             |
+--------------------------------------------------------------------------------------------------+
                                                   |
      +--------------------------------------------+--------------------------------------------+
      |                                            |                                            |
      v                                            v                                            v
[Scenario 1: S3 Copy Failure]       [Scenario 2: Mongo Tx Retry]       [Scenario 3: Client 503 Replay]
- s3Provider.copyFile() throws       - WiredTiger WriteConflict        - Client retries same Idempotency-Key
- Journal marked AMBIGUOUS           - withRequiredTransaction retries - Fast-path check finds Response doc
- Quarantine armed (40s)            - responseId & pubAttemptId STABLE - Payload hash matches
- Reservation.release() called      - S3 files ALREADY promoted       - Returns 200 OK + existing ID
- uploadedKeys purged (staging+dest) - commitInTransaction idempotent  - ZERO duplicate copies executed
- Response doc NEVER created        - No duplicate S3 calls            - Zero data corruption
+--------------------------------------------------------------------------------------------------+
```

1. **Scenario 1: Remote S3 Copy Failure / Timeout:**
   - If `s3Provider.copyFile()` fails, `StorageService.copyFile()` catches the error.
   - It updates the journal record for `operationId` to `status: AMBIGUOUS` with `quarantinedUntil = now + 40000`.
   - The error propagates to `responseController.js:817` (`catch (uploadOrDbError)`).
   - Because `persistenceCommitted` is false, `SubmissionReservationManager.release()` is invoked with `uploadedKeys`.
   - Both `stagingKey` and any created `finalKey` are deleted from S3.
   - The reservation is marked `abandoned`.
   - Result: Zero committed response records, zero orphaned files, zero false journal records.
2. **Scenario 2: WiredTiger WriteConflict Retry (`TransientTransactionError`):**
   - File promotion happens at lines 620–671, **outside** `withRequiredTransaction()`.
   - `responseId` (line 573) and `publicationAttemptId` (line 535) are instantiated **outside** `withRequiredTransaction()`.
   - If `withRequiredTransaction()` retries its callback due to a lock race on `Form`:
     - `responseId` and `publicationAttemptId` remain identical across retries (verified by `publicationIdentity.test.js:77`).
     - S3 copy is NOT repeated.
     - `StorageJournal.commitInTransaction()` (line 780) is idempotent: it matches `destinationKey` with `status: CONFIRMED` and sets `status: COMMITTED`.
3. **Scenario 3: Client Idempotent Replay (Same `Idempotency-Key`):**
   - If the first attempt committed and the client retries, line 486 detects the existing response:
     ```javascript
     if (existingResponse.payloadHash && existingResponse.payloadHash !== payloadHash) {
       return res.status(409).json({ ... });
     }
     ```
   - It returns `200 OK` with the existing response ID without re-executing uploads or copies.
4. **Scenario 4: Duplicate Copy on Destination Key:**
   - Each `storageService.copyFile()` call generates a fresh, unique `operationId` (`crypto.randomUUID()`).
   - If a copy is retried, a distinct journal entry is created in `StorageJournal`.
   - The verified `payloadSize` and `payloadHash` will be identical because the staged content is identical.
   - Provenance is fully preserved.

### 4.2 Non-Destructive Staging Cleanup Sequencing (Item 14)
The sequence in `responseController.js` guarantees that staging cleanup cannot destroy the source before destination provenance is recorded:

```
[Timeline of Events in responseController.js]
T1: storageService.uploadFile()       --> Records PutObject (stagingKey) in Journal with size + hash
T2: StorageReservation.recordStaged() --> Staging key durable in MongoDB reservation
T3: storageService.copyFile()         --> 1. StorageJournal.create() [DISPATCHED, size, hash, responseId]
                                      --> 2. S3 CopyObjectCommand executed
                                      --> 3. StorageJournal.updateOne() [CONFIRMED, matchedCount verified]
T4: completeFilePromotion()           --> Promotion marked complete in reservation
T5: withRequiredTransaction()         --> 1. Form lock acquired
                                      --> 2. markCommitting() pre-commit fence
                                      --> 3. Response.create() inserted
                                      --> 4. SubmissionReservationManager.finalize()
                                      --> 5. StorageJournal.commitInTransaction() [COMMITTED]
T6: Transaction Commits Durably       --> MongoDB persistence finalized
-------------------------------------- COMMIT BARRIER --------------------------------------
T7: performStagingCleanup()           --> Deletes stagingKey from S3
```

- **Structural Proof:** `performStagingCleanup()` is located at line 801, strictly **after** `withRequiredTransaction()` has fully committed at line 794.
- Inside `SubmissionReservationManager.performStagingCleanup()`, line 1275 enforces:
  ```javascript
  const claimQuery = {
    leaseId,
    status: 'finalized', // <--- CAN ONLY RUN ON COMMITTED/FINALIZED RESERVATIONS
    ...
  };
  ```
- If an error occurs at any point during T1–T5, `performStagingCleanup()` is NEVER invoked.
- When `performStagingCleanup()` runs at T7, destination provenance (`destinationKey`, `payloadSize`, `payloadHash`, `responseId`, `publicationAttemptId`) has **already been durably committed** in MongoDB `StorageJournal`.
- Even after `stagingKey` is purged at T7, the destination object is 100% self-verifying.

---

## 5. Evaluation of Required Adversarial Test Cases

The audit evaluated seven (7) required test scenarios to validate complete remediation:

### Test Evaluation Matrix

| Test ID | Scenario Description | Expected System Behavior | Verification Criteria |
| :--- | :--- | :--- | :--- |
| **TEST-01** | Production Response Controller passes exact staged size and SHA-256 | `copyFile()` receives exact binary size and SHA-256 digest from staged file | `expect(copySpy).toHaveBeenCalledWith(stagingKey, finalKey, expect.objectContaining({ payloadSize: 2048, payloadHash: expectedSha256 }))` |
| **TEST-02** | StorageJournal records destination key, response identity, attempt identity | `StorageJournal` document contains correct `destinationKey`, `responseId`, and `publicationAttemptId` | `expect(journalDoc.destinationKey).toBe(finalKey); expect(journalDoc.responseId).toEqual(responseId); expect(journalDoc.publicationAttemptId).toBe(pubAttemptId)` |
| **TEST-03** | CopyObject retry does not corrupt provenance | Transaction retry preserves pre-generated identities and identical metadata | `journalDoc.payloadHash` and `payloadSize` remain constant across retries; no duplicate S3 copies |
| **TEST-04** | Missing size/hash is rejected / fails closed | Controller or service throws when size/hash is missing or malformed | Rejects `null`, negative size, or invalid hex with explicit error; aborts promotion |
| **TEST-05** | Staging cleanup after successful copy preserves recovery evidence | Post-cleanup recovery verification succeeds with PASS (Case 50) | `verifyRecoverySet()` returns `PASS`; does NOT fail with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` |
| **TEST-06** | Copy failure does not create false committed record | S3 copy failure triggers AMBIGUOUS status, reservation release, and no COMMITTED journal doc | `StorageJournal.countDocuments({ destinationKey, status: 'COMMITTED' }) === 0`; Response count is 0 |
| **TEST-07** | Zero-match journal confirmation fails safely | `confRes.matchedCount === 0` throws, rolls back reservation, and aborts submission | Throws `StorageJournal operation ... not found to confirm`; returns 500; no committed Response |

---

## 6. Concrete Specification of Code Modifications

Below are the exact code modifications formulated to remediate the defect across all three components.

### 6.1 `server/src/models/storageJournal.js`
Add `publicationAttemptId` to `storageJournalSchema`:

```diff
--- a/server/src/models/storageJournal.js
+++ b/server/src/models/storageJournal.js
@@ -64,6 +64,11 @@ const storageJournalSchema = new mongoose.Schema(
     reservationLeaseId: {
       type: String,
       default: null,
       index: true
     },
+    publicationAttemptId: {
+      type: String,
+      default: null,
+      index: true
+    },
     bucket: {
       type: String,
       required: true,
```

### 6.2 `server/src/services/StorageService.js`
Preserve `publicationAttemptId` and enforce fail-closed metadata validation:

```diff
--- a/server/src/services/StorageService.js
+++ b/server/src/services/StorageService.js
@@ -258,8 +258,20 @@ class StorageService {
         const operationId = options.operationId || crypto.randomUUID();
         const shouldJournal = options.journal !== false && isJournalingActive();
         const bucket = resolveBucketName();
+
+        if (options.responseId) {
+          if (typeof options.payloadSize !== 'number' || options.payloadSize < 0 || !Number.isInteger(options.payloadSize)) {
+            throw new TypeError(`StorageService.copyFile: valid non-negative integer payloadSize is required for response attachments, got ${options.payloadSize}`);
+          }
+          if (typeof options.payloadHash !== 'string' || !/^[0-9a-f]{64}$/i.test(options.payloadHash)) {
+            throw new TypeError(`StorageService.copyFile: valid 64-character hex payloadHash is required for response attachments, got ${options.payloadHash}`);
+          }
+        }
+
         const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
         const payloadHash = options.payloadHash || null;
+        const publicationAttemptId = options.publicationAttemptId || null;
 
         if (shouldJournal) {
           await StorageJournal.create(
@@ -274,6 +286,7 @@ class StorageService {
                 formId: options.formId || null,
                 responseId: options.responseId || null,
                 reservationLeaseId: options.reservationLeaseId || null,
+                publicationAttemptId,
                 status: STORAGE_JOURNAL_STATUS.DISPATCHED
               }
             ],
```

### 6.3 `server/src/controllers/responseController.js`
Calculate verified binary SHA-256 and size from the exact upload buffer and pass to `copyFile`:

```diff
--- a/server/src/controllers/responseController.js
+++ b/server/src/controllers/responseController.js
@@ -582,8 +582,23 @@ export const submitResponse = async (req, res, next) => {
         const stagingKey = `staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}`;
         const finalKey = item.key || `forms/${form._id}/responses/${item.fileId}.${item.safeExt}`;
 
-        const fileStream = fs.createReadStream(item.file.path);
-        fileStream.on('error', () => {}); // Ignore stream errors caused by async file deletion in tests
+        // Read uploaded file payload into memory once to guarantee cryptographic byte invariance (TOCTOU protection)
+        const fileBuffer = item.file.buffer || (item.file.path ? await fs.promises.readFile(item.file.path) : null);
+        if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) {
+          const readErr = new Error(`Failed to load file payload for question ${item.question._id}`);
+          readErr.statusCode = 500;
+          throw readErr;
+        }
+        const stagedPayloadSize = fileBuffer.length;
+        const stagedPayloadHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
+
+        if (typeof item.file.size === 'number' && item.file.size !== stagedPayloadSize) {
+          const sizeMismatchErr = new Error(`File size discrepancy: expected ${item.file.size}, got ${stagedPayloadSize}`);
+          sizeMismatchErr.statusCode = 400;
+          throw sizeMismatchErr;
+        }
+
         uploadedKeys.push(stagingKey);
         const stagedRecorded = await SubmissionReservationManager.recordStagedKey(
           leaseId,
@@ -595,7 +610,7 @@ export const submitResponse = async (req, res, next) => {
           conflictErr.statusCode = 409;
           throw conflictErr;
         }
-        await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
+        await storageService.uploadFile(fileBuffer, stagingKey, item.canonicalMime, {
           formId: form._id,
           reservationLeaseId: leaseId,
           abortSignal: uploadAbortController.signal
@@ -613,7 +628,7 @@ export const submitResponse = async (req, res, next) => {
           throw conflictErr;
         }
 
-        stagedFiles.push({ item, stagingKey, finalKey });
+        stagedFiles.push({ item, stagingKey, finalKey, payloadSize: stagedPayloadSize, payloadHash: stagedPayloadHash });
       }
 
       // Promote staged files to permanent response namespace before transactional commit
@@ -644,6 +659,9 @@ export const submitResponse = async (req, res, next) => {
           formId: form._id,
           reservationLeaseId: leaseId,
           responseId,
+          publicationAttemptId,
+          payloadSize: staged.payloadSize,
+          payloadHash: staged.payloadHash,
           contentType: staged.item.canonicalMime,
           abortSignal: uploadAbortController.signal
         });
```

---

## 7. Concrete Test Design Specification

A dedicated integration test suite (`server/src/tests/causalFence/copyObjectProvenance.test.js`) should be added to validate these mechanics:

```javascript
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import multer from 'multer';
import os from 'os';
import fs from 'fs';
import path from 'path';

import Form from '../../models/form.js';
import Question from '../../models/question.js';
import Response from '../../models/response.js';
import User from '../../models/user.js';
import SubmissionReservation from '../../models/submissionReservation.js';
import StorageJournal, { STORAGE_JOURNAL_STATUS, STORAGE_OPERATION_TYPE } from '../../models/storageJournal.js';
import storageService from '../../services/StorageService.js';
import { submitResponse } from '../../controllers/responseController.js';
import { startReplSet, stopReplSet } from '../../testUtils/replSetHelper.js';
import { ensureSlotsExist, acquireInstanceLease } from '../../services/instanceLeaseService.js';
import { verifyRecoverySet } from '../../utils/recoveryVerifier.js';

describe('CopyObject Production Provenance Integration Suite (Phase 2D.1K.14.1.7.4)', () => {
  let replSet, app, testUser, testForm, testQuestion;

  beforeAll(async () => {
    replSet = await startReplSet([Form, Question, Response, User, SubmissionReservation, StorageJournal]);
    const upload = multer({ dest: os.tmpdir() });
    app = express();
    app.use(express.json());
    app.post('/api/responses/:formId', upload.any(), submitResponse);
  });

  afterAll(async () => {
    await stopReplSet(replSet);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Form.deleteMany({});
    await Question.deleteMany({});
    await Response.deleteMany({});
    await SubmissionReservation.deleteMany({});
    await StorageJournal.deleteMany({});
    await User.deleteMany({});
    await ensureSlotsExist();
    await acquireInstanceLease({ skipHeartbeat: true });

    testUser = await User.create({ name: 'Prov User', email: 'prov@test.com', password: 'password123' });
    testForm = await Form.create({ ownerId: testUser._id, title: 'Provenance Form', status: 'published' });
    testQuestion = await Question.create({ formId: testForm._id, type: 'file', label: 'File Upload', order: 0 });
  });

  it('PROV-01: Response controller passes exact staged size, SHA-256, and publicationAttemptId to copyFile', async () => {
    const copySpy = vi.spyOn(storageService, 'copyFile');
    const pdfContent = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const expectedSize = pdfContent.length;
    const expectedHash = crypto.createHash('sha256').update(pdfContent).digest('hex');

    const tempPath = path.join(os.tmpdir(), `test-${Date.now()}.pdf`);
    fs.writeFileSync(tempPath, pdfContent);

    try {
      const res = await request(app)
        .post(`/api/responses/${testForm._id}`)
        .field('answers', JSON.stringify([]))
        .attach(`file_${testQuestion._id}`, tempPath);

      expect(res.status).toBe(201);
      expect(copySpy).toHaveBeenCalledTimes(1);

      const [srcKey, dstKey, options] = copySpy.mock.calls[0];
      expect(srcKey).toContain(`staging/forms/${testForm._id}/`);
      expect(dstKey).toContain(`forms/${testForm._id}/responses/`);
      expect(options.payloadSize).toBe(expectedSize);
      expect(options.payloadHash).toBe(expectedHash);
      expect(options.publicationAttemptId).toBeDefined();
      expect(typeof options.publicationAttemptId).toBe('string');
      expect(options.responseId).toBeDefined();

      // Verify StorageJournal document
      const journalEntry = await StorageJournal.findOne({ destinationKey: dstKey, type: STORAGE_OPERATION_TYPE.COPY_OBJECT });
      expect(journalEntry).not.toBeNull();
      expect(journalEntry.status).toBe(STORAGE_JOURNAL_STATUS.COMMITTED);
      expect(journalEntry.payloadSize).toBe(expectedSize);
      expect(journalEntry.payloadHash).toBe(expectedHash);
      expect(journalEntry.publicationAttemptId).toBe(options.publicationAttemptId);
      expect(journalEntry.responseId.toString()).toBe(res.body.data.id);
    } finally {
      try { fs.unlinkSync(tempPath); } catch (e) { void e; }
    }
  });

  it('PROV-02: Offline recovery verifier passes (Case 50) after post-commit staging cleanup purges stagingKey', async () => {
    const pdfContent = Buffer.from('%PDF-1.4\nSynthetic Recovery Verification Stream\n%%EOF\n');
    const expectedSize = pdfContent.length;
    const expectedHash = crypto.createHash('sha256').update(pdfContent).digest('hex');

    const tempPath = path.join(os.tmpdir(), `test-recov-${Date.now()}.pdf`);
    fs.writeFileSync(tempPath, pdfContent);

    try {
      const res = await request(app)
        .post(`/api/responses/${testForm._id}`)
        .field('answers', JSON.stringify([]))
        .attach(`file_${testQuestion._id}`, tempPath);

      expect(res.status).toBe(201);
      const responseDoc = await Response.findById(res.body.data.id);
      const destKey = responseDoc.answers[0].value.key;

      // Assert staging key is cleaned up from storage
      // In synthetic inventory, only destKey is present (stagingKey was purged post-commit)
      const syntheticRecoveryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recov-test-'));
      const manifest = {
        recoverySetId: 'recov-set-01',
        createdAt: new Date().toISOString(),
        quiescence: { status: 'QUIESCED', activeInstanceId: 'inst-01' },
        storage: { bucket: 'paperless' },
        artifacts: {
          mongoBackup: { path: 'mongo.json', sha256: '', size: 0 },
          minioInventory: { path: 'minio.json', sha256: '', size: 0 }
        }
      };

      const journalDoc = await StorageJournal.findOne({ destinationKey: destKey }).lean();
      const mongoData = {
        responses: [responseDoc.toObject()],
        storageJournals: [journalDoc],
        instanceLeases: []
      };
      const inventoryData = [
        {
          key: destKey,
          size: expectedSize,
          sha256: expectedHash,
          lastModified: new Date().toISOString(),
          etag: 'mock-etag'
        }
      ];

      fs.writeFileSync(path.join(syntheticRecoveryDir, 'manifest.json'), JSON.stringify(manifest));
      fs.writeFileSync(path.join(syntheticRecoveryDir, 'mongo.json'), JSON.stringify(mongoData));
      fs.writeFileSync(path.join(syntheticRecoveryDir, 'minio.json'), JSON.stringify(inventoryData));

      // Calculate artifact checksums and update manifest
      manifest.artifacts.mongoBackup.sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(syntheticRecoveryDir, 'mongo.json'))).digest('hex');
      manifest.artifacts.mongoBackup.size = fs.statSync(path.join(syntheticRecoveryDir, 'mongo.json')).size;
      manifest.artifacts.minioInventory.sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(syntheticRecoveryDir, 'minio.json'))).digest('hex');
      manifest.artifacts.minioInventory.size = fs.statSync(path.join(syntheticRecoveryDir, 'minio.json')).size;
      fs.writeFileSync(path.join(syntheticRecoveryDir, 'manifest.json'), JSON.stringify(manifest));

      const verifierResult = await verifyRecoverySet(syntheticRecoveryDir);
      expect(verifierResult.decision).toBe('PASS');
    } finally {
      try { fs.unlinkSync(tempPath); } catch (e) { void e; }
    }
  });

  it('PROV-03: Zero-match journal confirmation fails safely and aborts submission', async () => {
    vi.spyOn(StorageJournal, 'updateOne').mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });
    const tempPath = path.join(os.tmpdir(), `test-zeromatch-${Date.now()}.pdf`);
    fs.writeFileSync(tempPath, Buffer.from('%PDF-1.4\n%%EOF\n'));

    try {
      const res = await request(app)
        .post(`/api/responses/${testForm._id}`)
        .field('answers', JSON.stringify([]))
        .attach(`file_${testQuestion._id}`, tempPath);

      expect(res.status).toBe(500);
      const count = await Response.countDocuments({ formId: testForm._id });
      expect(count).toBe(0);
    } finally {
      try { fs.unlinkSync(tempPath); } catch (e) { void e; }
    }
  });
});
```

---

## 8. Summary of Specialist Conclusions

1. **Root Cause Confirmed:** `responseController.js:643-649` failed to supply `payloadSize` and `payloadHash` to `storageService.copyFile()`.
2. **Mechanism of Disaster:** Staging cleanup purges the source object post-commit. Without self-contained metadata on the `CopyObject` journal record, offline recovery verification (`recoveryVerifier.js`) fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (Case 51).
3. **Cryptographic Integrity:** The file must be read into memory once to eliminate TOCTOU race risks. The hash must be the byte-level SHA-256 of the binary payload, completely distinct from the JSON answers idempotency hash (`computePayloadHash`).
4. **Identity Binding:** `publicationAttemptId` and `responseId` must be preserved in both `StorageService.copyFile()` and `storageJournalSchema`.
5. **Fail-Closed Protection:** Missing or malformed `payloadSize` or `payloadHash` must throw immediately and abort promotion. Zero-match journal updates must fail closed.
6. **Remediation Ready:** Complete code diffs and test specifications have been formulated to achieve total cross-store provenance closure.
