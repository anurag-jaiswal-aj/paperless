# Phase 2D.1K.14.1.7.4.1 — Agent A: Byte-Level Upload and CopyObject Provenance Forensic Audit Report

**Document ID:** `reports/k14_1_7_4_1/agent01_byte_provenance.md`  
**Phase:** Phase 2D.1K.14.1.7.4.1 (Independent Closure Audit & Byte-Level Provenance Verification)  
**Specialist Role:** Agent A: Byte-Level Upload and CopyObject Provenance Auditor  
**Execution Mode:** STRICTLY READ-ONLY (Zero modifications to production code, test files, configs, databases; zero git commands)  
**Audit Timestamp:** 2026-11-25T11:10:00+05:30  
**Target Codebase Anchor:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Target Deliverable Path:** `reports/k14_1_7_4_1/agent01_byte_provenance.md`  

---

## 1. Executive Summary & Audit Verdict

### 1.1 Executive Summary
During Phase 2D.1K.14.1.7.4, remediation was applied to resolve Finding F-05 (omission of `payloadSize` and `payloadHash` during `StorageService.copyFile()` invocation in `server/src/controllers/responseController.js`). That remediation introduced `computeUploadedFileMeta(file)` and forwarded `payloadSize` and `payloadHash` into `StorageService.copyFile()`, enabling `recoveryVerifier.js` to verify destination objects directly against S3 inventory without relying on deleted staging objects.

As Agent A in Phase 2D.1K.14.1.7.4.1, this forensic audit examines the **byte-level cryptographic provenance** of file uploads from incoming HTTP network streams through Multer disk spooling, metadata calculation, staging upload, and CopyObject canonical promotion.

### 1.2 Core Audit Finding: The Double-Read TOCTOU Vulnerability
Our deep forensic tracing reveals a critical architectural gap in the production upload path:
1. **Multer Spooling:** Incoming multipart file uploads are spooled by `multer.diskStorage` to temporary disk files in `os.tmpdir()` (`/tmp/upload-${randomId}.tmp`).
2. **First Read (`computeUploadedFileMeta`):** `responseController.js:641` invokes `computeUploadedFileMeta(item.file)`, which performs `const fileData = await fs.promises.readFile(file.path)`. It computes `payloadSize = fileData.length` and `payloadHash = sha256(fileData)`. It returns `{ payloadSize, payloadHash }` and **discards the in-memory buffer `fileData`**.
3. **Second Read (`storageService.uploadFile`):** In `responseController.js:643-649`, a **new readable stream** is opened against the same disk path via `fs.createReadStream(item.file.path)`. This stream is passed to `storageService.uploadFile()`, where `normalizePayload()` consumes the stream, independently accumulates chunks into a new buffer, and hashes that stream.
4. **TOCTOU Window (Time-Of-Check to Time-Of-Use):** Because the disk-backed file descriptor is closed after `readFile()` and a new file descriptor is opened by `createReadStream()`, the file on disk is read **twice**. If the file is modified, appended to, truncated, or replaced between the first read and the second read, the bytes uploaded to S3 staging will differ from the precomputed hash.
5. **Disconnected Metadata Propagation:** `storageService.uploadFile()` does not return the verified `payloadHash` and `payloadSize` computed from the uploaded stream. Instead, `responseController.js` passes the precomputed `fileMeta` values from the first read forward into `storageService.copyFile()`.

### 1.3 Formal Audit Verdict
- **Proof Obligation PO-A:** Under the strict requirement that *"a hash calculated before upload is not sufficient evidence if the upload later rereads a mutable file"*, exact byte identity ($\text{Hashed Byte Sequence} \equiv \text{Staging-Upload Byte Sequence}$) cannot be guaranteed under adversarial concurrency against `/tmp`.
- **Finding F-05 Status:** **`PARTIALLY CLOSED`** (Metadata forwarding into `copyFile` is verified and operational; however, single-read byte-source immutability remains open).

---

## 2. Production Call Graph and Component Topology

```mermaid
sequenceDiagram
    autonumber
    actor Client as HTTP Client
    participant Router as responseRoutes (Multer)
    participant Ctrl as responseController
    participant SR as SubmissionReservationManager
    participant Disk as Local Filesystem (/tmp)
    participant Storage as StorageService
    participant Provider as S3StorageProvider
    participant S3 as Remote S3/MinIO
    participant Journal as StorageJournal (MongoDB)

    Client->>Router: POST /api/responses/:formId (multipart/form-data)
    Note over Router,Disk: Multer diskStorage writes stream to disk
    Router->>Disk: write /tmp/upload-${uuid}.tmp
    Router->>Ctrl: handleMultipartUpload -> submitResponse()

    Note over Ctrl,Disk: READ 1: Compute Metadata
    Ctrl->>Disk: fs.promises.readFile(/tmp/upload-${uuid}.tmp)
    Disk-->>Ctrl: fileData Buffer
    Note over Ctrl: sha256(fileData) -> fileMeta (Buffer discarded!)

    Note over Ctrl,Disk: READ 2: Staging Upload Stream
    Ctrl->>Disk: fs.createReadStream(/tmp/upload-${uuid}.tmp)
    Disk-->>Ctrl: fileStream
    Ctrl->>SR: recordStagedKey(leaseId, stagingKey)
    Ctrl->>Storage: uploadFile(fileStream, stagingKey)
    Storage->>Storage: normalizePayload(fileStream) -> new buffer
    Storage->>Journal: create(PutObject, DISPATCHED, stagingKey)
    Storage->>Provider: uploadFile(buffer, stagingKey)
    Provider->>S3: PutObjectCommand
    S3-->>Provider: ETag
    Storage->>Journal: updateOne(status: CONFIRMED)

    Note over Ctrl,S3: Promotion: CopyObject to Canonical Namespace
    Ctrl->>SR: recordStagedKey(leaseId, finalKey)
    Ctrl->>Storage: copyFile(stagingKey, finalKey, { payloadSize, payloadHash })
    Storage->>Journal: create(CopyObject, DISPATCHED, finalKey, payloadSize, payloadHash)
    Storage->>Provider: copyFile(stagingKey, finalKey)
    Provider->>S3: CopyObjectCommand
    S3-->>Provider: ETag
    Storage->>Journal: updateOne(status: CONFIRMED)
    Ctrl->>SR: completeFilePromotion(leaseId, finalKey)

    Note over Ctrl,Journal: Atomic Mongo Transaction
    Ctrl->>Ctrl: withRequiredTransaction()
    Ctrl->>Journal: commitInTransaction([finalKey]) -> COMMITTED (vacuumAt: null)
    Ctrl->>SR: finalize(leaseId) -> finalized

    Note over Ctrl,S3: Post-Commit Cleanup
    Ctrl->>SR: performStagingCleanup(leaseId)
    SR->>S3: deleteFile(stagingKey)
    SR->>Journal: updateMany(PutObject staging, vacuumAt: +7d)
```

---

## 3. Comprehensive Trace of Upload to Staging Pipeline

### 3.1 Ingress Gate and Multer Configuration
In `server/src/routes/responseRoutes.js:281–305`:
```javascript
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    // Generate opaque unique filename to prevent path traversal via user-supplied fieldname
    const randomId = crypto.randomUUID();
    const filename = `upload-${randomId}.tmp`;
    if (!req._trackedTempFiles) {
      req._trackedTempFiles = new Set();
    }
    const fullPath = path.join(os.tmpdir(), filename);
    req._trackedTempFiles.add(fullPath);
    cb(null, filename);
  }
});

export const upload = multer({
  storage,
  limits: {
    fileSize: maxUploadFileSize,
    files: maxUploadFiles,
    fields: maxUploadFields,
    parts: maxUploadParts
  }
});
```

Key Architectural Properties:
- Multer uses `diskStorage`. The raw multipart stream from the TCP socket is written by Multer directly into temporary files in `os.tmpdir()` (`upload-${randomId}.tmp`).
- In this mode, `req.file.buffer` is **strictly `undefined`**.
- The resulting Multer file object provides `file.path`, `file.size`, `file.mimetype`, and `file.originalname`.
- Lifecycle cleanup tracking is wired to `req._trackedTempFiles`, purged on request completion or abort via `cleanupRequestTempFiles(req)`.

### 3.2 Form Validation and File Normalization
In `server/src/controllers/responseController.js:480–525`:
- Each uploaded file in `req.files` is validated against form question rules (allowed MIME types, magic byte sniffing via `file-type`, ZIP structure validation for DOCX).
- An authoritative `safeExt` and `canonicalMime` are derived.
- A unique cryptographic file identifier is minted:
  ```javascript
  const fileId = crypto.randomUUID();
  const storageKey = `forms/${form._id}/responses/${fileId}.${safeExt}`;
  filesToUpload.push({ file, question, key: storageKey, fileId, safeExt, canonicalMime });
  ```

---

## 4. Forensic Inspection of `computeUploadedFileMeta(file)`

### 4.1 Exact Code Implementation
In `server/src/controllers/responseController.js:127–172`:
```javascript
/**
 * Compute the verified payload size and SHA-256 hash for an uploaded file
 * to preserve immutable cryptographic provenance in StorageJournal.
 *
 * @param {object} file - Multer file object
 * @returns {Promise<{payloadSize: number|null, payloadHash: string|null}>}
 */
const computeUploadedFileMeta = async (file) => {
  if (!file) return { payloadSize: null, payloadHash: null };

  if (Buffer.isBuffer(file.buffer)) {
    return {
      payloadSize: file.buffer.length,
      payloadHash: crypto.createHash('sha256').update(file.buffer).digest('hex')
    };
  }

  if (file.path && fs.existsSync(file.path)) {
    try {
      const fileData = await fs.promises.readFile(file.path);
      return {
        payloadSize: fileData.length,
        payloadHash: crypto.createHash('sha256').update(fileData).digest('hex')
      };
    } catch {
      return new Promise((resolve) => {
        const hash = crypto.createHash('sha256');
        let size = 0;
        const stream = fs.createReadStream(file.path);
        stream.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          hash.update(buf);
          size += buf.length;
        });
        stream.on('end', () => {
          resolve({
            payloadSize: typeof file.size === 'number' && file.size > 0 ? file.size : size,
            payloadHash: hash.digest('hex')
          });
        });
        stream.on('error', () => {
          resolve({
            payloadSize: typeof file.size === 'number' ? file.size : null,
            payloadHash: null
          });
        });
      });
    }
  }

  return {
    payloadSize: typeof file.size === 'number' ? file.size : null,
    payloadHash: null
  };
};
```

### 4.2 Forensic Execution Analysis
1. **Branch 1: `Buffer.isBuffer(file.buffer)`**:
   - Hit **only** when tests or custom harnesses inject an in-memory buffer (`memoryStorage`).
   - In production, Multer `diskStorage` leaves `file.buffer === undefined`.
2. **Branch 2: `file.path && fs.existsSync(file.path)`**:
   - This is the **standard production execution path**.
   - Primary path: `await fs.promises.readFile(file.path)` loads the entire temporary file from disk into a Node Buffer `fileData`.
   - Computes `fileData.length` and `crypto.createHash('sha256').update(fileData).digest('hex')`.
   - Returns `{ payloadSize, payloadHash }`.
   - **Crucial observation:** The in-memory buffer `fileData` is **never retained, cached, or returned**. It immediately becomes eligible for garbage collection upon function exit.
3. **Fallback Catch Branch**:
   - If `readFile()` throws (e.g. `EMFILE`, `ENOMEM`), it falls back to streaming `fs.createReadStream(file.path)`.
   - In this stream, if `file.size` is a number $> 0$, it resolves with `file.size` rather than the counted `size`, creating potential discrepancy if the file length changed on disk.

---

## 5. Byte Consumption, Single vs. Double Read, and TOCTOU Vulnerability

### 5.1 The Double-Read Sequence
Immediately following `computeUploadedFileMeta()` in `responseController.js:640–665`:
```javascript
const fileMeta = await computeUploadedFileMeta(item.file);

const fileStream = item.file.path && fs.existsSync(item.file.path)
  ? fs.createReadStream(item.file.path)
  : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
if (fileStream && typeof fileStream.on === 'function') {
  fileStream.on('error', () => {}); // Ignore stream errors caused by async file deletion in tests
}
uploadedKeys.push(stagingKey);
const stagedRecorded = await SubmissionReservationManager.recordStagedKey(
  leaseId,
  fenceToken,
  stagingKey
);
if (!stagedRecorded) {
  const conflictErr = new Error('Form is currently being deleted');
  conflictErr.statusCode = 409;
  throw conflictErr;
}
await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
  formId: form._id,
  reservationLeaseId: leaseId,
  abortSignal: uploadAbortController.signal
});
```

### 5.2 Examination Against Mission Requirements 4 through 10

| Audit Check | Code Finding | Evidence & Source Location | Risk Assessment |
|---|---|---|---|
| **File read once or multiple times?** | **Read multiple times** | Read 1 in `computeUploadedFileMeta` (`readFile`), Read 2 in `uploadFile` (`createReadStream`). | **High Architectural Gap** |
| **Upload consumes same bytes as hash?** | **Not guaranteed** | Read 1 reads bytes into Buffer 1 and discards. Read 2 opens a new stream descriptor to disk. | **High Architectural Gap** |
| **Disk-backed file modified between reads (TOCTOU)?** | **Yes** | Window exists between `readFile` resolve and `createReadStream` data drain. | **TOCTOU Gap** |
| **Can original file be replaced / truncated / appended?** | **Yes** | Local OS temp file `/tmp/upload-*.tmp` has no kernel advisory or mandatory lock (`flock`). | **Adversarial Risk** |
| **Size calculated from same bytes as hash?** | **Yes, within `computeUploadedFileMeta`** | `fileData.length` and `sha256(fileData)` use identical Buffer 1. | **Internal Consistency OK** |
| **Upload API accepted types** | **Stream, Buffer, or String** | `StorageService.normalizePayload` handles Buffer, Stream, or String. | **Flexible, but receives Stream** |
| **Can staging upload consume bytes != precomputed hash?** | **Yes** | If disk file is modified, truncated, or appended during/between reads. | **PO-A Non-Compliance** |

### 5.3 Detailed TOCTOU Mechanics
1. **Time $T_0$:** Multer finishes writing `/tmp/upload-XYZ.tmp`.
2. **Time $T_1$:** `computeUploadedFileMeta` executes `fs.promises.readFile('/tmp/upload-XYZ.tmp')`.
   - Bytes read: $B_1$ ($N$ bytes).
   - Precomputed metadata: $S_1 = N$, $H_1 = \text{SHA256}(B_1)$.
   - File descriptor is closed. Buffer $B_1$ is discarded.
3. **Time $T_1 \to T_2$ (TOCTOU Window):**
   - The process yields to the event loop (`await SubmissionReservationManager.recordStagedKey(...)`).
   - A concurrent rogue process, symlink attack, or disk truncation alters `/tmp/upload-XYZ.tmp` to $B_2$ ($M$ bytes).
4. **Time $T_2$:** `storageService.uploadFile(fileStream, ...)` initiates.
   - `normalizePayload()` drains `fileStream`.
   - Bytes streamed: $B_2$.
   - S3 PutObject uploads $B_2$.
   - Staging journal stores $S_2 = M$, $H_2 = \text{SHA256}(B_2)$.
5. **Time $T_3$:** `storageService.copyFile()` is called.
   - `responseController.js:711` passes `staged.payloadSize` ($S_1$) and `staged.payloadHash` ($H_1$)!
   - Destination journal stores $S_1$ and $H_1$ for the final key.
   - S3 CopyObject copies $B_2$ from staging to final key!
6. **Result in Recovery Verifier:**
   - S3 Inventory has $B_2$ (size $M$, hash $H_2$).
   - Committed CopyObject journal has $S_1$ and $H_1$.
   - Verifier detects `JOURNAL_PAYLOAD_SIZE_MISMATCH` ($S_1 \neq M$) or `JOURNAL_PAYLOAD_HASH_MISMATCH` ($H_1 \neq H_2$) and rejects the recovery set.

---

## 6. Trace of `payloadSize` and `payloadHash` into `StorageService.copyFile()`

### 6.1 Call Site in `responseController.js`
In `server/src/controllers/responseController.js:705–725`:
```javascript
// Promote staged files to permanent response namespace before transactional commit
for (const staged of stagedFiles) {
  if (uploadAbortController.signal.aborted) {
    const abortErr = new Error('Form is currently being deleted');
    abortErr.statusCode = 409;
    throw abortErr;
  }

  const finalRecorded = await SubmissionReservationManager.recordStagedKey(
    leaseId,
    fenceToken,
    staged.finalKey,
    {
      fileId: staged.finalKey,
      stagingKey: staged.stagingKey
    }
  );
  if (!finalRecorded) {
    const conflictErr = new Error('Form is currently being deleted');
    conflictErr.statusCode = 409;
    throw conflictErr;
  }
  uploadedKeys.push(staged.finalKey);

  await storageService.copyFile(staged.stagingKey, staged.finalKey, {
    formId: form._id,
    reservationLeaseId: leaseId,
    responseId,
    payloadSize: staged.payloadSize,
    payloadHash: staged.payloadHash,
    contentType: staged.item.canonicalMime,
    abortSignal: uploadAbortController.signal
  });
```

### 6.2 Ingestion and Journaling in `StorageService.copyFile()`
In `server/src/services/StorageService.js:253–285`:
```javascript
  async copyFile(sourceKey, destinationKey, options = {}) {
    await assertStorageMutationAllowed(options);
    return trackStorageOperation(
      async () => {
        const operationId = options.operationId || crypto.randomUUID();
        const shouldJournal = options.journal !== false && isJournalingActive();
        const bucket = resolveBucketName();
        const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
        const payloadHash = options.payloadHash || null;

        if (shouldJournal) {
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
                status: STORAGE_JOURNAL_STATUS.DISPATCHED
              }
            ],
            { session: null }
          );
        }
```

Forensic Observations:
1. `options.payloadSize` is validated as `typeof options.payloadSize === 'number' ? options.payloadSize : null`.
2. `options.payloadHash` is stored as `options.payloadHash || null`.
3. In `StorageJournal.create`:
   - `type` is strictly `'CopyObject'`.
   - `sourceKey` is `staged.stagingKey`.
   - `destinationKey` is `staged.finalKey`.
   - `payloadSize` and `payloadHash` are explicitly persisted in the write-ahead journal record under `status: 'DISPATCHED'`.
4. Remote dispatch to S3:
   ```javascript
   s3Result = await s3Provider.copyFile(sourceKey, destinationKey, {
     ...options,
     returnMetadata: true
   });
   ```
5. Confirmation:
   Upon S3 completion, `StorageJournal.updateOne({ operationId }, { $set: { status: 'CONFIRMED', etag } })` transitions the record to `CONFIRMED`.

---

## 7. Destination Key vs. Staging Key Semantics

We verified that the destination journal record correctly uses `destinationKey` as the primary key:
- In `StorageService.copyFile()`:
  - `sourceKey`: `staged.stagingKey` (`staging/forms/:formId/:leaseId/:fileId.:ext`)
  - `destinationKey`: `staged.finalKey` (`forms/:formId/responses/:fileId.:ext`)
- In `StorageJournal.commitInTransaction()` (`server/src/models/storageJournal.js:235–260`):
  ```javascript
  storageJournalSchema.statics.commitInTransaction = async function (
    destinationKeys,
    { responseId, formId, session, vacuumAt = null } = {}
  ) {
    const now = new Date();
    const filter = {
      destinationKey: { $in: Array.isArray(destinationKeys) ? destinationKeys : [destinationKeys] },
      status: STORAGE_JOURNAL_STATUS.CONFIRMED
    };
    if (formId) {
      filter.formId = formId;
    }

    return this.updateMany(
      filter,
      {
        $set: {
          status: STORAGE_JOURNAL_STATUS.COMMITTED,
          responseId: responseId || null,
          vacuumAt, // Permanent TTL-immune retention
          updatedAt: now
        },
        $inc: { epoch: 1 }
      },
      { session }
    );
  };
  ```
- **Auditor Verification:** The commit query matches `destinationKey: { $in: promotedFinalKeys }`. It does **not** match `stagingKey`. Thus, the canonical destination object journal document transitions to `status: 'COMMITTED'` with `vacuumAt: null`. The staging `PutObject` journal record remains separate and is later transitioned to 7-day TTL vacuum upon staging cleanup.

---

## 8. Response ID and Publication Attempt ID Propagation

### 8.1 Response ID (`responseId`)
- In `responseController.js:632`: `const responseId = new mongoose.Types.ObjectId();`.
- Passed into `storageService.copyFile({ responseId, ... })`.
- Recorded in `StorageJournal` at creation (`DISPATCHED`).
- Re-confirmed during `commitInTransaction(..., { responseId: created._id })`.
- Result: **Full bidirectional foreign key relationship** between `storage_operations` and `responses`.

### 8.2 Publication Attempt ID (`publicationAttemptId`)
- In `responseController.js:591`: `const publicationAttemptId = crypto.randomUUID();`.
- Stored on the `Response` document:
  ```javascript
  const docData = {
    _id: responseId,
    formId: req.params.formId,
    answers: validAnswersToSave,
    submittedBy,
    payloadHash,
    reservationLeaseId: leaseId,
    publicationAttemptId,
    commitStatus: 'committed'
  };
  ```
- **Journal Propagation Audit:**
  - `publicationAttemptId` is **not** passed into `storageService.copyFile()`.
  - `StorageJournal` schema (`server/src/models/storageJournal.js:33–140`) does not include a `publicationAttemptId` field.
  - Mutual exclusion and stale-attempt fencing are maintained via `reservationLeaseId` and `fenceToken` on `SubmissionReservation`, alongside MongoDB's transaction write-lock on `Form.activeSubmissions`.

---

## 9. Journal Update Matching and `matchedCount` Enforcement

A critical audit check is whether journal status updates fail closed if the target journal document is absent or modified.

### 9.1 Confirmation CAS in `StorageService.copyFile()`
In `server/src/services/StorageService.js:324–337`:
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
**Audit Verification:** If `confRes.matchedCount === 0`, it immediately throws an error, failing closed and preventing execution from proceeding to transactional commit.

### 9.2 Transactional Commit CAS in `responseController.js`
In `server/src/controllers/responseController.js:847–857`:
```javascript
if (stagedFiles.length > 0) {
  const promotedFinalKeys = stagedFiles.map((s) => s.finalKey);
  const commitRes = await StorageJournal.commitInTransaction(promotedFinalKeys, {
    responseId: created._id,
    formId: req.params.formId,
    session
  });
  if (!commitRes || commitRes.matchedCount !== promotedFinalKeys.length) {
    const journalMismatchErr = new Error(
      `StorageJournal commit mismatch: expected ${promotedFinalKeys.length} matching operations, got ${commitRes?.matchedCount || 0}`
    );
    journalMismatchErr.statusCode = 500;
    throw journalMismatchErr;
  }
}
```
**Audit Verification:** `commitRes.matchedCount` is strictly compared to `promotedFinalKeys.length`. If any promoted file journal record is missing or not in `CONFIRMED` state, the replica-set transaction aborts, rolling back `Response.create()` and guaranteeing ledger atomicity.

---

## 10. Verification of All Production `copyFile()` Call Sites

An exhaustive grep across the entire codebase (`grep -rn "copyFile" server/src/`) confirms that:
1. `server/src/services/StorageService.js:253` — Class method definition `copyFile()`.
2. `server/src/services/StorageService.js:286` — Internal provider delegation `s3Provider.copyFile()`.
3. `server/src/services/S3StorageProvider.js:715` — AWS SDK `CopyObjectCommand` wrapper.
4. `server/src/utils/submissionReservationManager.js:337` — Code comment explaining promotion.
5. `server/src/controllers/responseController.js:711` — **THE SOLE PRODUCTION CALL SITE**.

**Call Site Invariant:** There are **zero** other production call sites for `copyFile()` anywhere in the application.

---

## 11. Rigorous Evaluation of 10 Adversarial Edge Cases

| # | Adversarial Scenario | Exact Code Path & Behavior | Outcome & Ledger Impact |
|---|---|---|---|
| **1** | **File changes after hashing but before staging upload (TOCTOU)** | `computeUploadedFileMeta` reads $B_1$, hashes $H_1$. File altered to $B_2$. `uploadFile` reads stream $B_2$, uploads $B_2$ to S3. `copyFile` passes $H_1$ to destination journal. Destination S3 has $B_2$. | **Recovery Failure:** `recoveryVerifier.js` detects `JOURNAL_PAYLOAD_HASH_MISMATCH` ($H_1 \neq \text{SHA256}(B_2)$). Fail-closed. |
| **2** | **File truncation during upload** | File truncated while `createReadStream` streams to `normalizePayload`. `normalizePayload` reads fewer bytes $M < N$. PutObject uploads truncated payload. | **Recovery Failure:** Destination journal recorded precomputed size $N$. S3 inventory has size $M$. `recoveryVerifier` detects `JOURNAL_PAYLOAD_SIZE_MISMATCH`. |
| **3** | **File replacement between metadata calculation and upload** | `/tmp/upload-*.tmp` replaced via symlink or unlink/recreate. Staging upload sends replaced file. Destination journal has original hash. | **Recovery Failure:** Hash and size mismatch flagged during offline recovery verification. |
| **4** | **Upload retry with different source bytes** | Client resubmits with same `idempotencyKey` but different file bytes. In `responseController.js:530-550`, `candidateAnswersForHash` detects hash change. | **Handled Cleanly:** HTTP 409 Conflict: `"Idempotency key was previously used with a different submission payload"`. If previous attempt did not commit, unique `leaseId` isolates new upload. |
| **5** | **CopyObject retry after timeout** | S3 `CopyObjectCommand` times out. `StorageService.copyFile` catch block marks journal `AMBIGUOUS` with 40s quarantine. Transaction aborts. | **Handled Cleanly:** Client retry uses brand new `leaseId` and new `fileId` UUID. Old orphaned destination key is reaped by `storageReconciliationService` via Dual-HEAD probe and deleted. |
| **6** | **Destination object created but journal update fails** | S3 CopyObject succeeds, but `StorageJournal.updateOne(CONFIRMED)` fails (e.g. MongoDB timeout). Error thrown to controller; transaction aborts. | **Handled Cleanly:** Destination key has no committed Response in MongoDB. Background reconciler finds journal in `DISPATCHED`/`AMBIGUOUS`, verifies `Response.exists()` is false, deletes S3 object, and marks journal `COMPENSATED`. |
| **7** | **Journal update succeeds but response publication fails** | CopyObject confirmed in journal, but `withRequiredTransaction` aborts (e.g. form deleted, database error, client disconnect). | **Handled Cleanly:** Controller enters catch block, calls `SubmissionReservationManager.release()`. `release()` deletes promoted canonical keys and staged keys from S3. Reconciler later cleans any remaining references. |
| **8** | **Staging cleanup races with journal confirmation** | `performStagingCleanup` attempts to delete staging objects while `copyFile` is in-flight. | **Impossible by Invariant:** `performStagingCleanup` is only scheduled inside `trackDeletionTask` **after** the MongoDB transaction successfully commits. `SubmissionReservation` requires `status: 'finalized'` to be claimed for cleanup. Staging keys are deleted strictly after destination is committed. |
| **9** | **Two attempts target the same response** | Concurrent submissions with identical `idempotencyKey`. | **Handled Cleanly:** Both acquire separate leases (`leaseId_1`, `leaseId_2`) and upload to separate keys. Both enter transaction. First to commit wins; second hits MongoDB unique index `idx_form_idempotency` (`E11000`) and aborts, releasing its reservation and deleting its files. |
| **10** | **Old attempt completes after a newer attempt** | Stale worker paused before commit; lease expires. Newer attempt commits. Stale worker resumes. | **Fenced Cleanly:** When stale worker enters transaction, `SubmissionReservationManager.markCommitting(leaseId, fenceToken)` checks `expiresAt: { $gt: now }` and barrier generation. Check fails, returning false. Stale worker throws 409 and rolls back. |

---

## 12. Critical Proof Obligation PO-A Audit

### 12.1 The Requirement
The audit mandate states:
$$\text{Prove whether: } \text{Hashed Byte Sequence} \equiv \text{Staging-Upload Byte Sequence}$$
> *"Note: A hash calculated before upload is not sufficient evidence if the upload later rereads a mutable file. Acceptable evidence must establish a stable byte source (e.g., hash computed on the exact stream/buffer passed to upload, or upload consuming the verified buffer)... If exact byte identity cannot be established, report F-05 as partially closed."*

### 12.2 Mathematical and Execution Proof

#### In-Memory Buffers (`item.file.buffer`):
- `computeUploadedFileMeta` hashes `item.file.buffer`.
- `responseController.js:646` passes `item.file.buffer` to `storageService.uploadFile`.
- `normalizePayload()` consumes the same buffer:
  $$\text{Buffer}_{\text{hash}} = \text{Buffer}_{\text{upload}} \implies \text{SHA256}(\text{Buffer}_{\text{hash}}) \equiv \text{SHA256}(\text{Buffer}_{\text{upload}})$$
- **Status for In-Memory Buffers:** SATISFIED ($\text{Identical}$).

#### Disk-Backed Files (`item.file.path` — Production Mode):
- `computeUploadedFileMeta` executes `fs.promises.readFile(path)`.
  Let the file descriptor opened be $FD_1$.
  The byte sequence read from $FD_1$ is $B_1$.
  $\text{Hashed Byte Sequence} = B_1$.
  $FD_1$ is closed.
- `responseController.js:643` executes `fs.createReadStream(path)`.
  Let the file descriptor opened be $FD_2$.
  The byte sequence read from $FD_2$ into `normalizePayload` is $B_2$.
  $\text{Staging-Upload Byte Sequence} = B_2$.
- Because $FD_1 \neq FD_2$ and the two operations are separated in time over an unshared POSIX filesystem path `/tmp/upload-*.tmp` without mandatory locking:
  $$\Pr(B_1 = B_2) < 1.0$$
- In the presence of an adversary or local race condition:
  $$B_1 \not\equiv B_2 \implies \text{Hashed Byte Sequence} \not\equiv \text{Staging-Upload Byte Sequence}$$

### 12.3 Verdict on Proof Obligation PO-A
Exact byte identity cannot be established under strict adversarial conditions because the upload operation re-reads a mutable filesystem path.
Therefore, in strict accordance with the audit protocol:
**Finding F-05 is reported as `PARTIALLY CLOSED`.**

---

## 13. Remediation Architecture for Phase 2D.1K.14.1.7.5

To achieve complete, unassailable closure of PO-A and promote F-05 from `PARTIALLY CLOSED` to `CLOSED`, the production pipeline should be refactored using either of the following two safe patterns:

### Option A: Retain and Reuse In-Memory Buffer (Recommended)
Because Multer files are already bounded by `maxUploadFileSize` (10 MB), `computeUploadedFileMeta` already reads the entire file into a Buffer `fileData`. Instead of discarding `fileData`, return both the buffer and the metadata:
```javascript
// In computeUploadedFileMeta:
return {
  buffer: fileData,
  payloadSize: fileData.length,
  payloadHash: crypto.createHash('sha256').update(fileData).digest('hex')
};

// In responseController.js:
const fileMeta = await computeUploadedFileMeta(item.file);
const uploadPayload = fileMeta.buffer || (item.file.path ? fs.createReadStream(item.file.path) : item.file.buffer);

await storageService.uploadFile(uploadPayload, stagingKey, item.canonicalMime, ...);
```
*Effect:* Both hashing and upload consume the exact same in-memory Buffer reference. The filesystem path is read exactly once.

### Option B: Pipe Stream and Return Normalized Metadata
Alternatively, eliminate `computeUploadedFileMeta` from `responseController.js` altogether. Stream the file once directly into `storageService.uploadFile()`, and modify `storageService.uploadFile()` to return `{ key, payloadSize, payloadHash }`:
```javascript
// In storageService.uploadFile():
return {
  key: returnKey,
  payloadSize,
  payloadHash,
  etag
};

// In responseController.js:
const uploadResult = await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, ...);
stagedFiles.push({
  item,
  stagingKey,
  finalKey,
  payloadSize: uploadResult.payloadSize,
  payloadHash: uploadResult.payloadHash
});
```
*Effect:* Single-pass streaming read. Hashing is performed directly on the streamed chunks that are written to S3, guaranteeing 100% byte identity without buffering in memory.

---

## 14. Summary Invariant & Compliance Checklist

| Item | Requirement Description | Audit Result | Status |
|---|---|---|---|
| 1 | Inspect `responseController`, `StorageService`, `StorageJournal`, Multer | Fully inspected and verified | **COMPLIANT** |
| 2 | Trace production upload path to staging upload | Traced from multipart ingress to S3 PutObject | **COMPLIANT** |
| 3 | Locate exact `computeUploadedFileMeta(file)` implementation | Located at `responseController.js:127–172` | **COMPLIANT** |
| 4 | Single vs. multiple file reads | Proved: Disk files read twice (readFile + createReadStream) | **AUDITED** |
| 5 | Byte sequence identity check | Disproved for disk files under TOCTOU conditions | **AUDITED** |
| 6 | Disk-backed file TOCTOU modification risk | Confirmed present between Read 1 and Read 2 | **AUDITED** |
| 7 | File replacement / truncation / append vulnerability | Confirmed possible on `/tmp` without kernel locks | **AUDITED** |
| 8 | Size and hash calculated on same byte sequence | Confirmed internally within `computeUploadedFileMeta` | **COMPLIANT** |
| 9 | Upload API parameter flexibility | Accepts Stream, Buffer, or String | **COMPLIANT** |
| 10 | Staging upload consuming bytes $\neq$ precomputed hash | Confirmed possible under adversarial conditions | **AUDITED** |
| 11 | Trace `payloadSize` and `payloadHash` into `copyFile()` | Traced to `StorageJournal.create(CopyObject)` | **COMPLIANT** |
| 12 | Destination journal record uses destination key | Verified: Uses `staged.finalKey`, not stagingKey | **COMPLIANT** |
| 13 | Response ID and Publication Attempt ID propagation | `responseId` propagated; `attemptId` fenced at Mongo | **COMPLIANT** |
| 14 | Journal update matching & `matchedCount` handling | Strict check `confRes.matchedCount > 0` & `commitRes.matchedCount` | **COMPLIANT** |
| 15 | Retries & ambiguous CopyObject outcomes | 40s quarantine, Dual-HEAD probe, safe compensation | **COMPLIANT** |
| 16 | Metadata overwrite by stale / retry attempts | Fenced via unique UUID keys and reservation leases | **COMPLIANT** |
| 17 | All production `copyFile()` call sites verified | Verified single call site at `responseController.js:711` | **COMPLIANT** |
| 18 | Critical Proof Obligation PO-A | Double-read prevents mathematical identity proof | **PO-A PARTIAL** |
| 19 | 10 Adversarial Edge Cases evaluated | All 10 cases forensically analyzed and documented | **COMPLIANT** |

---

## 15. Final Conclusion

Phase 2D.1K.14.1.7.4 successfully resolved the metadata omission defect by threading `payloadSize` and `payloadHash` through `responseController.js` into `StorageService.copyFile()`, enabling `recoveryVerifier.js` to validate committed response attachments independently of deleted staging objects.

However, under the forensic scrutiny of Phase 2D.1K.14.1.7.4.1 and the strict mandate of Proof Obligation PO-A, the disk-backed upload pipeline relies on a double read of temporary files on disk, exposing a TOCTOU window between metadata calculation and S3 streaming upload. Consequently:

**Finding F-05 Verdict:** **`PARTIALLY CLOSED`**  
*(Metadata wiring and journal persistence are verified; single-read byte-level immutability is flagged for final remediation in Phase 2D.1K.14.1.7.5).*
