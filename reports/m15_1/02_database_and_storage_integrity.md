# 02 — Database and Storage Integrity

## Verified
- **Database Transaction:** `bulkDeleteResponses` and `deleteResponse` wrap form locking, `Response.find`/`deleteMany`, and `StorageJournal.create` inside `withRequiredTransaction(..., { partitionKey: String(req.params.formId) })`.
- **Storage Key Classification:** `buildStorageDeletionPlan` filters `answer.value.key` through `classifyStorageKey(key, formId)` and only queues Category A keys.
- **Batch Semantics:** Atomic at the MongoDB transaction level (all matched responses in `formId` are deleted together; `404` if none match). S3 cleanup runs post-commit.

## Defective & Corrected in M15.1
- `dispatchPendingStorageDeletes` now transitions `StorageJournal` `PENDING` -> `DISPATCHED`, calls `storageService.deleteFile(op.key, { operationId: op.operationId, formId, journal: false })`, and updates `StorageJournal` to `CONFIRMED` (with `vacuumAt`) on success or `AMBIGUOUS` (with `quarantinedUntil`) on failure.

## Known Limitations
- S3/MinIO and MongoDB do not form a single atomic distributed transaction; post-commit S3 failures are quarantined in `StorageJournal` (`AMBIGUOUS`) for background reconciliation.
- Tests used mocked `storageService.deleteFile` rather than live MinIO/S3.
