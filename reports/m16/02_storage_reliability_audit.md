# 02 — Storage Reliability Audit

## Verified Facts
- `StorageJournal` (`server/src/models/storageJournal.js`) provides durable intent logging with `idx_reconciler_quarantine_poll` and `idx_storage_journal_ttl_vacuum`.
- `ReconciliationScheduler` (`server/src/server.js:1061-1063, 1150-1151`) runs background reconciliation and stops with `{ timeoutMs: 1000 }` on shutdown.
- `quiescenceService.js` coordinates pausing/restarting `ReconciliationScheduler` around backup quiescence.
- Real MinIO integration tests exist in `server/src/controllers/minioIntegration.test.js` and `server/src/services/S3StorageProviderMinioConformance.test.js`.

## Confirmed Defects
1. **TTL Leak on Reconciled Deletes**: `StorageJournal.confirmOperation` (`server/src/models/storageJournal.js:245-292`) does not set `vacuumAt`. Reconciled `DELETE_OBJECT` records from `StorageReconciliationService.reconcileDelete` (`server/src/services/storageReconciliationService.js:472, 528`) remain in `storage_operations` indefinitely.
2. **Unbounded `reconciliationPasses`**: `StorageJournal.claimForReconciliation` increments `reconciliationPasses: 1`, but `StorageReconciliationService` never checks `reconciliationPasses` to cap retries, apply exponential backoff, or dead-letter permanently failing operations.

## Known Limitations
- MongoDB and S3/MinIO do not form a single atomic distributed transaction; post-commit S3 failures rely on `StorageJournal` (`AMBIGUOUS` + `quarantinedUntil`) and background reconciliation.
