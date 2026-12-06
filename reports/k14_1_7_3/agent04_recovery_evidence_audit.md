# Agent D: StorageJournal Retention and Recovery Completeness Audit Report

**Phase:** Phase 2D.1K.14.1.7.3  
**Auditor:** Agent D (StorageJournal Retention and Recovery Completeness Auditor)  
**Execution Mode:** Strictly Read-Only (Zero code/schema/test/config mutations)  
**Timestamp:** 2026-11-25T10:45:00+05:30  
**Overall Decision:** **`CONDITIONAL / REMEDIATED IN CODE, BUT OPERATIONAL MIGRATION & COPYOBJECT PAYLOAD METADATA FIX REQUIRED`**

---

## Executive Summary

As part of Phase 2D.1K.14.1.7.3, Agent D conducted an exhaustive, strictly read-only audit of storage journal retention, storage mutation coverage, cryptographic provenance, and offline recovery verification across the Paperless codebase.

### Key Audit Findings:
1. **Existing TTL Index & BSON Semantics:**
   - The TTL index `idx_storage_journal_ttl_vacuum` on `{ vacuumAt: 1 }` with `expireAfterSeconds: 0` remains actively defined in `server/src/models/storageJournal.js:195-198`.
   - Documents with `vacuumAt: null` are BSON Type 10 (`0x0A: Null`). Under the MongoDB WiredTiger TTL specification, they **never expire** and are completely immune to `TTLMonitor` deletion.
   - For newly published responses, `commitInTransaction()` sets `vacuumAt: null`, preventing the 7-day automated purge that caused the K.14.1.7.1 audit rejection.
2. **Historical Database Vulnerability:**
   - Any historical records created prior to K.14.1.7.2 retain absolute dates in `vacuumAt`. **Application code updates do not retroactively alter MongoDB documents.** Existing records will be permanently deleted by `TTLMonitor` when their dates pass unless an out-of-band operational database migration is executed.
3. **Storage Mutation Inventory:**
   - Every S3 mutation pathway in the application was inventoried. Zero direct S3 SDK calls bypass `StorageService` or quiescence fencing.
   - However, **deletion tombstones** (`deleteFile`, `deleteFiles`) and **staging cleanup records** continue to arm a 7-day TTL (`vacuumAt: now + 7 days`).
   - Zombie blob compensations (`storageReconciliationService.js:444`) and abandoned records (`markAbandoned`) arm a 24-hour TTL (`vacuumAt: now + 24 hours`).
4. **CopyObject Provenance Gap (High Severity):**
   - In `server/src/controllers/responseController.js:643-649`, the call to `storageService.copyFile()` omits `payloadSize` and `payloadHash`.
   - Consequently, promoted canonical files have `payloadSize: null` and `payloadHash: null` in their `COMMITTED` `StorageJournal` records.
   - Server-side S3 `CopyObject` copies metadata from staging to canonical in S3, but this does not populate the MongoDB journal fields.
   - Because `performStagingCleanup()` deletes the staging file (`sourceKey`) from S3 post-commit, offline verification in `recoveryVerifier.js:1214-1249` **strictly fails closed** with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` on real backup recovery sets!
5. **Multipart Upload Coverage:**
   - Multipart uploads are supported in model enums and reconciler dispatch, but **zero application producers** create multipart uploads. User uploads are handled via Multer and single-part `PutObjectCommand`.
6. **Response Attachment Cross-Verification:**
   - Stage D in `recoveryVerifier.js:1286-1322` successfully iterates over every response in `mongoData.responses`, verifying that referenced attachments exist in MinIO inventory and are backed by a `COMMITTED` journal entry.
7. **Response Deletion Collision Bug:**
   - In `responseController.js:2085-2134`, `deleteResponse` creates a `StorageJournal` document with `status: PENDING` in the transaction, and then outside the transaction calls `storageService.deleteFile({ operationId })`, which attempts another insert with the same `operationId`, triggering an `E11000 duplicate key error`. Remote S3 deletion is aborted and deferred to background reconciliation.

---

## Section A: Existing TTL Index Verification

### 1. Exact Index Name and Definition in `storageJournal.js`
In `server/src/models/storageJournal.js:195-198`:
```javascript
storageJournalSchema.index(
  { vacuumAt: 1 },
  { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }
);
```
- **Index Name:** `idx_storage_journal_ttl_vacuum`
- **Indexed Keys:** `{ vacuumAt: 1 }` (ascending on `vacuumAt`)
- **Options:** `{ name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }`

### 2. Retention Setting (`expireAfterSeconds: 0`)
The index continues to use `expireAfterSeconds: 0`. Under MongoDB TTL indexing rules, an expiration threshold of `0` means the document expires immediately when the system clock reaches or exceeds the date stored in the indexed field:
$$\text{Expiration Time} = \text{ISODate}(vacuumAt) + 0 \text{ seconds}$$

### 3. BSON Semantics of `vacuumAt: null` Under MongoDB TTL Index Specification
According to MongoDB's official manual:
- TTL indexes only expire documents if the indexed field contains a BSON Date or an array of Dates (`BSON Type 9`).
- If the indexed field is `null` (`BSON Type 10`), a string, a number, or absent, MongoDB's background `TTLMonitor` thread **skips the document entirely**.
- **Verification:** Documents with `vacuumAt: null` are permanently immune to automated TTL expiration.

### 4. Fate of Existing Historical Records
- In Phase K.14.1.7, `commitInTransaction()` set `vacuumAt = new Date(now.getTime() + 7 * 24 * 3600 * 1000)`.
- Existing historical documents already written to MongoDB with `vacuumAt: ISODate(...)` will continue to be deleted by MongoDB's `TTLMonitor` once their 7-day retention period elapses.
- Application code updates do **not** retroactively update documents in MongoDB collections.
- **Required Action:** An operational database migration is mandatory upon deployment.

### 5. Four-Way Architectural Distinction

```
+-----------------------------------------------------------------------------------+
| 1. APPLICATION CODE LOGIC                                                         |
|    - commitInTransaction() sets vacuumAt: null (Default parameter)               |
|    - markCompensated() accepts vacuumHours: null -> vacuumAt: null                |
|    - deleteFile() & deleteFiles() arm vacuumAt: now + 7 days                      |
|    - performStagingCleanup() arms vacuumAt: now + 7 days on PUT_OBJECT records    |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| 2. DATABASE INDEX DEFINITION                                                      |
|    - idx_storage_journal_ttl_vacuum active on { vacuumAt: 1 }                     |
|    - expireAfterSeconds: 0 scans collection every 60s                             |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| 3. HISTORICAL RECORD STATE                                                        |
|    - Pre-existing records contain ISODate values                                  |
|    - WILL BE PURGED by TTLMonitor unless migrated                                 |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| 4. REQUIRED DEPLOYMENT MIGRATION                                                  |
|    - db.storage_operations.updateMany(                                            |
|        { status: 'COMMITTED', vacuumAt: { $ne: null } },                           |
|        { $set: { vacuumAt: null } }                                               |
|      )                                                                            |
+-----------------------------------------------------------------------------------+
```

### 6. Verification of `vacuumHours: null`
In `server/src/models/storageJournal.js:411-414`:
```javascript
vacuumAt:
  typeof vacuumHours === 'number' && vacuumHours > 0
    ? new Date(now.getTime() + vacuumHours * 3600 * 1000)
    : null
```
- When `vacuumHours === null`, `typeof vacuumHours === 'number'` is `false`, setting `vacuumAt: null` (permanent retention).
- When `vacuumHours === 0`, `vacuumHours > 0` is `false`, setting `vacuumAt: null`.
- However, in `markAbandoned()` (`storageJournal.js:445`):
  `vacuumAt: new Date(now.getTime() + vacuumHours * 3600 * 1000)` does not check for `null`. Passing `null` results in `now.getTime() + 0` (immediate expiration).

### 7. Other Code Paths Assigning `vacuumAt`
The following code paths still assign `vacuumAt` dates:
1. `StorageService.js:410` (`deleteFile`): sets `vacuumAt: now + 7 days`.
2. `StorageService.js:509` (`deleteFiles`): sets `vacuumAt: now + 7 days`.
3. `submissionReservationManager.js:1387` (`performStagingCleanup`): sets `vacuumAt: now + 7 days` on original staging `PUT_OBJECT` records.
4. `storageReconciliationService.js:444` (`reconcileUploadOrCopy` zombie compensation): sets `vacuumAt: now + 24 hours`.
5. `storageReconciliationService.js:320, 499` (`markAbandoned`): sets `vacuumAt: now + 24 hours`.

---

## Section B: Storage Mutation Completeness Inventory

Every storage mutation pathway across the system was traced and analyzed:

| Mutation Type | Caller & Invocation | Target S3 Key | Attempt / Provider Call | `payloadHash` & `payloadSize` | StorageJournal Event | Terminal State | Offline Verifier Behavior |
|---|---|---|---|---|---|---|---|
| **PUT_OBJECT (Staging)** | `responseController.js:598` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.uploadFile` (`PutObjectCommand`) | SHA-256 digest & byte length computed from buffer | `StorageJournal.create()` (`DISPATCHED`) -> updated to `CONFIRMED` | Settles as `CONFIRMED`. Post-commit cleanup arms `vacuumAt: now + 7d` | Ignored if deleted; fails under 2-way check if left in inventory |
| **COPY_OBJECT (Promotion)** | `responseController.js:643` | `forms/:formId/responses/:fileId` | `s3Provider.copyFile` (`CopyObjectCommand`) | **OMITTED by caller (`null` in journal)** | `StorageJournal.create()` (`DISPATCHED`) -> `CONFIRMED` -> `COMMITTED` | `COMMITTED`, `vacuumAt: null` | Checked in Stage D. Missing hash/size triggers fallback to `sourceKey`; fails if staging deleted |
| **TRANSACTIONAL_COMMIT** | `responseController.js:780` | Array of final keys | MongoDB replica-set transaction update | Matched keys, `responseId`, `formId` | Atomic update: `status: COMMITTED`, `vacuumAt: null`, `epoch + 1` | `COMMITTED`, `vacuumAt: null` | Confirms attachment matches inventory and response |
| **DELETE_OBJECT (Staging Cleanup)** | `submissionReservationManager.js:1357` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.deleteFile` (`DeleteObjectCommand`) | N/A | `deleteFile()` journals `DISPATCHED` -> `CONFIRMED` (`vacuumAt: now + 7d`) | `CONFIRMED`, `vacuumAt: now + 7d` | Deleted key must not exist in inventory |
| **DELETE_OBJECT (Reservation Abandonment)** | `submissionReservationManager.js:672+` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.deleteFile` | N/A | `deleteFile()` journals `DISPATCHED` -> `CONFIRMED` (`vacuumAt: now + 7d`) | `CONFIRMED`, `vacuumAt: now + 7d` | Deleted key must not exist in inventory |
| **DELETE_OBJECT (Response Deletion)** | `responseController.js:2123` | `forms/:formId/responses/:fileId` | `s3Provider.deleteFile` | N/A | Duplicate key error on `deleteFile()`! S3 delete aborted; swept by reconciler | `CONFIRMED`, `vacuumAt: now + 7d` (via reconciler) | Deleted key must not exist in inventory |
| **DELETE_OBJECTS (Form Cascade)** | `formController.js:1118` | Array of `forms/:formId/...` | `s3Provider.deleteFiles` (`DeleteObjectsCommand`) | N/A | Batch `insertMany()` -> `CONFIRMED` (`vacuumAt: now + 7d`) | `CONFIRMED`, `vacuumAt: now + 7d` | Deleted keys must not exist in inventory |
| **DELETE_OBJECT (Reconciler 404)** | `storageReconciliationService.js:215` | `forms/:formId/...` | `s3Provider.deleteFile` | N/A | `markCompensated(..., { vacuumHours: null })` | `COMPENSATED`, `vacuumAt: null` | Verified absent from inventory |
| **DELETE_OBJECT (Zombie Cleanup)** | `storageReconciliationService.js:416` | `forms/:formId/...` | `s3Provider.deleteFile` | N/A | `markCompensated(..., default)` | `COMPENSATED`, `vacuumAt: now + 24h` | Verified absent from inventory |
| **DELETE_OBJECT (Prefix Sweep)** | `prefixSweepService.js:249` | Unreferenced mature keys | `s3Provider.deleteFile` | N/A | Checkpoint saved in `sweep_checkpoints` | S3 object deleted | Checked against 5-tier ladder |
| **MULTIPART_UPLOAD** | None in production | N/A | None | N/A | Enum exists; zero producers | N/A | Handled in Stage D as addition |
| **Direct S3 SDK Calls** | None outside `S3StorageProvider.js` | N/A | Centralized in provider | N/A | Gated by `assertStorageMutationAllowed()` | N/A | N/A |

---

## Section C: CopyObject Verification Deep Dive

### 1. Parameter Inspection in `responseController.js:643-649`
```javascript
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```
- **`payloadSize`:** Omitted.
- **`payloadHash`:** Omitted.
- **`sourceKey`:** Passed (`staged.stagingKey`).
- **`destinationKey`:** Passed (`staged.finalKey`).
- **`responseId`:** Passed (`responseId`).
- **`formId`:** Passed (`form._id`).

### 2. Journal Record Generation in `StorageService.js:260-281`
```javascript
const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
const payloadHash = options.payloadHash || null;
```
Because neither option is provided, the journal record is saved with:
`payloadSize: null, payloadHash: null`.

### 3. Matched-Count Assertion Checks
1. In `StorageService.js:331-333`:
   ```javascript
   if (confRes.matchedCount === 0) {
     throw new Error(`StorageJournal operation ${operationId} not found to confirm`);
   }
   ```
2. In `responseController.js:785-791`:
   ```javascript
   const commitRes = await StorageJournal.commitInTransaction(promotedFinalKeys, { ... });
   if (!commitRes || commitRes.matchedCount !== promotedFinalKeys.length) {
     throw new Error(`StorageJournal commit mismatch...`);
   }
   ```
   Both matched-count checks are strictly enforced.

### 4. Does Copied Metadata Prove Destination Bytes?
- **No.** AWS S3 / MinIO server-side copy executes internally. The `CopyObjectCommand` returns only an ETag; it does not return the byte length or SHA-256 payload digest.
- While S3 replicates user metadata (`x-amz-meta-payload-hash`), this metadata is not read or written to the `StorageJournal` record.
- **Consequence for Offline Verification:** In `recoveryVerifier.js:1214-1249`, when `payloadSize` or `payloadHash` is null on a `CopyObject` record, the verifier looks up `sourceKey` in `inventoryKeysMap`. Because `performStagingCleanup()` deletes `sourceKey` immediately after submission, `sourceKey` is missing from the backup inventory, causing the verifier to **fail closed** with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.

---

## Section D: Multipart Coverage

1. **Support:**
   - Enum `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD` defined in `storageJournal.js:31`.
   - `storageReconciliationService.js:124` handles `MULTIPART_UPLOAD` identically to `PUT_OBJECT`.
   - `quiescenceService.js:1262, 1270` inspects `MultipartUpload` operations during drain.
   - `recoveryVerifier.js:950, 1179` includes `MultipartUpload` as a valid addition type.
2. **Rejection:**
   - S3 multipart uploads are not rejected, but no application endpoints expose or initiate S3 multipart uploads.
3. **Coverage:**
   - Production file uploads are ingested via HTTP `multipart/form-data` (Multer), buffered, and uploaded via atomic `PutObjectCommand`.
   - No `StorageJournal` records with type `MultipartUpload` are produced by application code.
4. **Reconciliation:**
   - `S3StorageProvider.js` implements `listMultipartUploads()` and `abortMultipartUpload()` for orphan cleanup.

---

## Section E: Response Attachment Cross-Verification (Stage D)

Stage D in `recoveryVerifier.js:1286-1322` was audited against its design requirements:

### 1. Response Iteration Completeness
- Every response in `mongoData.responses` is evaluated.
- Only non-committed responses (`resp.commitStatus !== 'committed'`) are skipped.
- Both object-format answers (`ans.value.key`) and legacy string answers are inspected.

### 2. MinIO Inventory Verification
- Every referenced attachment key must exist in `inventoryKeysMap`.
- If missing, emits `DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.

### 3. Committed StorageJournal Verification
- Every referenced attachment key must be backed by at least one `StorageJournal` record with `status: 'COMMITTED'`.
- If missing, emits `DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED`.

### 4. Cryptographic Hash Fail-Closed Behavior
- **CopyObject without hash (Real Case):** Fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` because `sourceKey` is absent from inventory.
- **PutObject without hash:** If a `PutObject` record has `payloadHash: null` or the inventory entry lacks `sha256`, the verifier **does not emit a failure** (`if (j.payloadHash && invEntry.sha256)` evaluates to false). This is a gap where a `PutObject` without hash passes without validation.
- **Response Document Hashes:** `Response` documents do not store attachment file hashes; hash verification relies entirely on `StorageJournal`.

---

## Section F: Permanent Recovery Evidence Assessment

### Verdict: **`NOT YET GENUINELY COMPLETE OR PERMANENT`**

While significant progress was achieved in K.14.1.7.2 by introducing `vacuumAt: null` in `commitInTransaction()`, the recovery evidence system cannot be certified as genuinely complete and permanent due to three critical remaining gaps:

1. **CopyObject Metadata Gap:**
   - `responseController.js:643` does not supply `payloadSize` and `payloadHash` to `copyFile()`.
   - The resulting `COMMITTED` records lack cryptographic digests.
   - Offline verification fails on real backups once staging keys are purged.
2. **Deletion and Compensation Ephemerality:**
   - Deletion tombstones (`deleteFile`, `deleteFiles`) are purged after 7 days by MongoDB's TTL index.
   - Zombie blob compensations are purged after 24 hours.
   - Long-term forensic audits cannot verify whether an absent file was legitimately deleted or lost.
3. **Historical Un-Migrated Data:**
   - Pre-existing MongoDB databases retain 7-day expiration dates on historical `COMMITTED` records, which will be purged by `TTLMonitor` unless an operational migration script is executed.

---

## Required Remediation Roadmap

1. **Remediation 1 (Immediate - High Priority):**
   In `server/src/controllers/responseController.js:643`, pass `payloadSize: staged.item.file.size` and `payloadHash` into `storageService.copyFile()`.
2. **Remediation 2 (Immediate - Operational):**
   Provide and execute an operational database migration script for production deployments:
   ```javascript
   db.storage_operations.updateMany(
     { status: 'COMMITTED', vacuumAt: { $ne: null } },
     { $set: { vacuumAt: null } }
   );
   ```
3. **Remediation 3 (Defense-in-Depth):**
   In `server/src/controllers/responseController.js:2121-2134`, resolve the `deleteResponse` operationId duplicate-key collision by passing `journal: false` or updating the existing record rather than creating a duplicate.
4. **Remediation 4 (Forensic Policy):**
   In `StorageService.js:410, 509` and `storageReconciliationService.js:444`, set `vacuumAt: null` on tombstones, or extend to an explicit organizational compliance retention window (e.g., 90–365 days).
