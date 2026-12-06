# Deliverable 8: `storage_mutation_coverage_audit.md`
# Domain 4: Storage Mutation Inventory, Call-Graph & Verification Completeness

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:45:00+05:30  
**Auditor:** Agent D (StorageJournal Retention and Recovery Completeness Auditor — Strictly Read-Only)  
**Audit Status:** Complete & Verified  

---

## 1. Complete Storage Mutation Inventory

Every storage mutation pathway across the codebase was inventoried and analyzed:

| # | Mutation Operation | Production Caller & Method | Target S3 Key | Attempt Mechanism | `payloadHash` & `payloadSize` | StorageJournal Event & Status | Terminal State & Retention | Offline Verifier Behavior (`recoveryVerifier.js`) |
|---|---|---|---|---|---|---|---|---|
| **1** | **PUT_OBJECT (Staging Upload)** | `responseController.js:598` via `StorageService.uploadFile()` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.uploadFile` with metadata `operation-id`, `payload-hash` | Computed in `normalizePayload()`: SHA-256 hex digest & byte length | `StorageJournal.create()` outside session -> `DISPATCHED` -> `CONFIRMED` upon S3 return | Settles as `CONFIRMED`. Post-commit staging cleanup sets `vacuumAt: now + 7d` | Staging key not expected in inventory once cleaned; if present without committed journal, fails under strict two-way reconciliation |
| **2** | **COPY_OBJECT (Staging Promotion)** | `responseController.js:643` via `StorageService.copyFile()` | `forms/:formId/responses/:fileId` (source: `staging/...`) | `s3Provider.copyFile` (`CopyObjectCommand`) with S3 default `MetadataDirective: COPY` | **OMITTED by caller (`responseController.js:643`)! Recorded as `null` in journal!** | `StorageJournal.create()` -> `DISPATCHED` -> `CONFIRMED` upon S3 return | Transitioned to `COMMITTED` with `vacuumAt: null` in business transaction | Checked in Stage D. Because `payloadHash`/`payloadSize` are `null`, falls back to checking `sourceKey` in inventory; fails closed if `sourceKey` is purged |
| **3** | **TRANSACTIONAL_COMMIT** | `responseController.js:780` via `StorageJournal.commitInTransaction()` | `forms/:formId/responses/:fileId` | Multi-document replica-set transaction update | Retains existing fields; associates `responseId` | Atomic update: `status: CONFIRMED -> COMMITTED`, `vacuumAt: null`, `epoch + 1` | `COMMITTED`, `vacuumAt: null` (**Permanent TTL-immune**) | Requires exact match in inventory. Cross-referenced with `mongoData.responses` |
| **4** | **DELETE_OBJECT (Staging Cleanup)** | `submissionReservationManager.js:1357` via `StorageService.deleteFile()` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.deleteFile` (`DeleteObjectCommand`) | N/A (deletion) | `StorageJournal.create()` -> `DISPATCHED` -> `CONFIRMED` with `vacuumAt: now + 7d` | `CONFIRMED`, `vacuumAt: now + 7d` (**Purged after 7 days**) | Deleted key must not exist in inventory; verified clean |
| **5** | **DELETE_OBJECT (Reservation Abandonment)** | `submissionReservationManager.js:672, 979, 1069, 1107, 1126, 1206` via `StorageService.deleteFile()` | `staging/forms/:formId/:leaseId/:fileId` | `s3Provider.deleteFile` | N/A (deletion) | `StorageJournal.create()` -> `DISPATCHED` -> `CONFIRMED` with `vacuumAt: now + 7d` | `CONFIRMED`, `vacuumAt: now + 7d` (**Purged after 7 days**) | Deleted key must not exist in inventory |
| **6** | **DELETE_OBJECT (Response Deletion)** | `responseController.js:2123` via `StorageService.deleteFile()` | `forms/:formId/responses/:fileId` | Intended `s3Provider.deleteFile` | N/A (deletion) | Step 1 creates `PENDING` in tx. Step 2 calls `deleteFile({ operationId })` which re-creates with same `operationId`, throwing E11000 duplicate key error! | Remains `PENDING` until swept by `storageReconciliationService.reconcileDelete()` | `reconcileDelete()` executes S3 delete, sets `CONFIRMED`, arms 7-day TTL |
| **7** | **DELETE_OBJECTS (Form Cascade Deletion)** | `formController.js:1118` via `StorageService.deleteFiles()` | Array of `forms/:formId/...` keys | `s3Provider.deleteFiles` (`DeleteObjectsCommand`) | N/A (batch deletion) | `StorageJournal.insertMany()` -> `DISPATCHED` -> `CONFIRMED` with `vacuumAt: now + 7d` | `CONFIRMED`, `vacuumAt: now + 7d` (**Purged after 7 days**) | All deleted keys must not exist in inventory |
| **8** | **DELETE_OBJECT (Reconciler 404 Prophylactic)** | `storageReconciliationService.js:215` via `storageAdapter.deleteFile()` | `forms/:formId/...` | `s3Provider.deleteFile` | N/A (cleanup) | `markCompensated(operationId, epoch, { vacuumHours: null })` | `COMPENSATED`, `vacuumAt: null` (**Permanent TTL-immune**) | Compensated object must not exist in inventory; tombstone verified |
| **9** | **DELETE_OBJECT (Reconciler Zombie Compensation)** | `storageReconciliationService.js:416` via `storageAdapter.deleteFile()` | `forms/:formId/...` | `s3Provider.deleteFile` | N/A (cleanup) | `markCompensated(operationId, epoch)` (defaults to `vacuumHours: 24`) | `COMPENSATED`, `vacuumAt: now + 24h` (**Purged after 24h**) | Compensated object must not exist in inventory |
| **10** | **DELETE_OBJECT (Prefix Sweep Orphan Purge)** | `prefixSweepService.js:249` via `storageAdapter.deleteFile()` | Unreferenced S3 keys passing 5-tier check | `s3Provider.deleteFile` | N/A (cleanup) | Checkpoint updated in MongoDB `sweep_checkpoints` collection | S3 object purged immediately | Evaluated against 5-tier reference ladder |
| **11** | **MULTIPART_UPLOAD (Create, Part, Complete)** | None in application code | N/A | None | N/A | Enum value `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD` exists; zero application producers | N/A | Handled in Stage D as addition type |
| **12** | **MULTIPART_UPLOAD (Abort)** | `S3StorageProvider.js:664` (`abortMultipartUpload`) | S3 key + uploadId | `AbortMultipartUploadCommand` | N/A | No journal record generated | Upload aborted in S3 | N/A |
| **13** | **Direct S3 SDK Calls** | None outside `S3StorageProvider.js` | N/A | All S3 SDK calls centralized in `S3StorageProvider.js` | N/A | Gated by `assertStorageMutationAllowed()` | N/A | N/A |

---

## 2. In-Depth CopyObject Verification

A critical path in Paperless is file promotion from staging to the permanent canonical namespace:
```javascript
// server/src/controllers/responseController.js:643-649
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```

### Forensic Findings:
1. **`payloadSize` & `payloadHash` Missing at Ingress:**
   - `responseController.js:643` does **not** pass `payloadSize` or `payloadHash` to `storageService.copyFile()`, despite `staged.item.file.size` being known.
   - In `StorageService.js:260-261`:
     ```javascript
     const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
     const payloadHash = options.payloadHash || null;
     ```
   - Consequently, the `CopyObject` record in `storage_operations` is created with:
     ```javascript
     payloadSize: null,
     payloadHash: null
     ```
2. **`sourceKey` & `destinationKey`:** Properly recorded in `StorageJournal`.
3. **`responseId` & `formId`:** Properly recorded in `StorageJournal`.
4. **Matched-Count Checks:**
   - In `StorageService.js:331-333`: `if (confRes.matchedCount === 0) throw new Error(...)` ensures the record was confirmed.
   - In `responseController.js:785-791`:
     ```javascript
     const commitRes = await StorageJournal.commitInTransaction(promotedFinalKeys, { ... });
     if (!commitRes || commitRes.matchedCount !== promotedFinalKeys.length) {
       throw new Error(`StorageJournal commit mismatch...`);
     }
     ```
     This strictly guarantees atomic transactional publication.
5. **Does Copied Metadata Prove Destination Bytes?**
   - **No.** The S3 `CopyObjectCommand` performs a server-side copy. While S3 returns an ETag, it does not return the payload byte stream or SHA-256 digest in `CopyObjectResult`.
   - Because `responseController.js` omits `payloadHash` and `payloadSize`, the `CopyObject` journal record lacks cryptographic provenance.
   - In `recoveryVerifier.js:1214-1249`:
     ```javascript
     if (j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash)) {
       const sourceInvEntry = inventoryKeysMap.get(j.sourceKey);
       if (!sourceInvEntry) {
         addFailure(
           DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY,
           `CopyObject operation "${j.operationId}" lacks payload metadata and sourceKey "${j.sourceKey}" is missing from inventory; cannot verify copy integrity`
         );
       }
     }
     ```
   - **Severe Consequence:** Post-submission, `performStagingCleanup()` deletes `sourceKey` from S3. When a backup is subsequently taken, `sourceKey` is absent from the MinIO inventory. Therefore, `recoveryVerifier.js` **fails closed** with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` on any real recovery set containing response attachments!

---

## 3. S3 Multipart Upload Coverage Assessment

1. **Application Usage:**
   - Paperless does **not** use S3 multipart uploads for user file ingestion.
   - File uploads are streamed via HTTP `multipart/form-data` (Multer), buffered, and uploaded via atomic `s3Provider.uploadFile` (`PutObjectCommand`).
2. **Schema & Model Support:**
   - `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD` exists in `storageJournal.js:31`.
   - `recoveryVerifier.js:950, 1179` classifies `MultipartUpload` as an addition operation.
   - `storageReconciliationService.js:124` routes `MultipartUpload` to `reconcileUploadOrCopy()`.
   - `quiescenceService.js:1262, 1270` inspects `MultipartUpload` records during quiescence drain.
3. **Provider Capabilities:**
   - `S3StorageProvider.js` implements `listMultipartUploads()` and `abortMultipartUpload()`.
   - `S3StorageProvider.js` does **not** implement `createMultipartUpload()`, `uploadPart()`, or `completeMultipartUpload()`.
4. **Conclusion:** Multipart upload is not actively produced by application workloads. If external multipart uploads occurred, they would not be journaled in `StorageJournal`.

---

## 4. Response Deletion (`deleteResponse`) In-Flight Collision Bug

In `server/src/controllers/responseController.js:2085-2134`:
1. Inside the MongoDB transaction, `StorageJournal.create()` inserts deletion intent records with `status: PENDING` and a generated `operationId`.
2. Outside the transaction, `storageService.deleteFile(op.key, { operationId: op.operationId })` is called.
3. In `StorageService.js:361-374`, `deleteFile()` executes:
   ```javascript
   await StorageJournal.create([{ operationId, type: DELETE_OBJECT, status: DISPATCHED, ... }]);
   ```
4. Because `operationId` is unique-indexed (`storageJournal.js:39`), this throws an `E11000 duplicate key error`!
5. As a result, the remote S3 deletion call (`s3Provider.deleteFile`) inside `StorageService.deleteFile()` is never reached.
6. The deletion remains deferred until `storageReconciliationService.reconcileDelete()` sweeps the `PENDING` record.

---

## 5. Audit Conclusion

- **Zero Direct S3 Bypasses:** Verified. All mutations go through `StorageService` and `S3StorageProvider`.
- **CopyObject Metadata Gap:** **HIGH SEVERITY**. `responseController.js` omits `payloadSize` and `payloadHash` during `copyFile()`, which triggers a fail-closed verifier error (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`) on real backup recovery sets.
- **Tombstone Retention:** Deletion tombstones (7 days) and zombie compensations (24h) are ephemeral, not permanent.
