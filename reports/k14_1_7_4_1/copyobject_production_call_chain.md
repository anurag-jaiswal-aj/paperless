# Phase 2D.1K.14.1.7.4.1 — Deliverable 4: CopyObject Production Call Chain & Propagation Verification

**Document Identifier:** `reports/k14_1_7_4_1/copyobject_production_call_chain.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Call Site Verification

An exhaustive AST and grep analysis across the entire `server/src/` repository was performed to locate every invocation of `copyFile()`:

```bash
grep -rn "copyFile(" server/src/
```

### Call Site Inventory:
1. **Production Controller:** `server/src/controllers/responseController.js:706-714` (sole production promotion path).
2. **Service Definition:** `server/src/services/StorageService.js:253` (`async copyFile(...)`).
3. **Provider Definition:** `server/src/services/S3StorageProvider.js:154` (`async copyFile(...)`).
4. **Test Fixtures:** Unit test files mocking or testing `storageService.copyFile`.

**Auditor Confirmation:** There are **zero alternate production call paths** that invoke `copyFile` or promote staged objects to canonical storage.

---

## 2. Argument Propagation Trace

In `server/src/controllers/responseController.js:706-714`:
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

### Downstream Trace into `StorageService.js:253-345`:
- `options.payloadSize` is evaluated: `typeof options.payloadSize === 'number' ? options.payloadSize : null`.
- `options.payloadHash` is evaluated: `options.payloadHash || null`.
- `StorageJournal.create()` persists:
  - `type: STORAGE_OPERATION_TYPE.COPY_OBJECT`
  - `destinationKey: staged.finalKey`
  - `sourceKey: staged.stagingKey`
  - `payloadSize: staged.payloadSize`
  - `payloadHash: staged.payloadHash`
  - `formId`, `responseId`, `reservationLeaseId`
  - `status: STORAGE_JOURNAL_STATUS.DISPATCHED`

### Downstream Confirmation:
Upon successful S3 copy completion:
- `StorageJournal.updateOne({ operationId }, { $set: { status: CONFIRMED, etag } })`.
- `matchedCount` check: Throws error if `matchedCount === 0`.
- Upon MongoDB transaction commit: `StorageJournal.commitInTransaction()` transitions records to `COMMITTED` with `vacuumAt: null`.

**Auditor Confirmation:** Propagation from `responseController.js` through `StorageService.js` into MongoDB `StorageJournal` is verified.
