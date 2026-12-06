# Phase 2D.1K.14.1.7.4 — Deliverable 3: CopyObject Production Call Graph & Promotion Architecture

**Document Identifier:** `reports/k14_1_7_4/copyobject_production_call_graph.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Architectural Call Graph: Staging to Canonical Promotion

The Paperless attachment lifecycle enforces a strict two-stage storage sequence to ensure zero orphaned canonical objects on failed submissions:

```
[Client Multipart Upload]
           │
           ▼
[Express / Multer Middleware] ──> writes temp file to disk /tmp/<file>
           │
           ▼
[responseController.js:submitResponse]
  1. Validates form schema, question rules, and MIME types.
  2. Acquires SubmissionReservation with leaseId and fenceToken.
  3. Computes verified binary SHA-256 hash & byte size via computeUploadedFileMeta(item.file).
  4. Uploads stream to staging S3 key:
     `staging/forms/${formId}/${leaseId}/${fileId}.${safeExt}`
     ──> invokes storageService.uploadFile()
     ──> persists StorageJournal record: type=PUT_OBJECT, status=CONFIRMED
  5. Asserts reservation renewal / fence validity.
  6. Promotes staged object to canonical S3 key:
     `forms/${formId}/responses/${fileId}.${safeExt}`
     ──> invokes storageService.copyFile(stagingKey, canonicalKey, {
           payloadSize, payloadHash, formId, responseId, reservationLeaseId
         })
     ──> persists StorageJournal record: type=COPY_OBJECT, status=CONFIRMED
  7. Completes transactional commit in MongoDB:
     ──> writes Response document
     ──> commits StorageJournal records: status=COMMITTED, vacuumAt=null
  8. Finalizes reservation status: status='finalized'.
           │
           ▼ (Background Worker / Asynchronous Cleanup)
[SubmissionReservationManager.performStagingCleanup]
  ──> scans stagingKeys
  ──> invokes storageService.deleteFile(stagingKey)
  ──> deletes staging object from S3 / MinIO storage
```

---

## 2. Sole Production Invocation of CopyObject

Exhaustive AST and string tracing across the entire codebase confirms that **there is exactly one production invocation** of `storageService.copyFile`:

- **File:** `server/src/controllers/responseController.js`
- **Lines:** 706–714 (post-remediation)
- **Call Signature:**
  ```javascript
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

### StorageService.copyFile Implementation (`server/src/services/StorageService.js:253-347`)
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
        await StorageJournal.create([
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
        ], { session: null });
      }
      ...
```

---

## 3. Propagation Integrity

By providing `payloadSize: staged.payloadSize` and `payloadHash: staged.payloadHash` directly into `storageService.copyFile()`, the resulting `StorageJournal` record created in MongoDB captures the immutable size and cryptographic digest at the exact instant of copy dispatch, eliminating null metadata in promoted records.
