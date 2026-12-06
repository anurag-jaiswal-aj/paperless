# 00 — Pre-Implementation Storage Audit

Verified `StorageJournal` (`server/src/models/storageJournal.js`) and `StorageReconciliationService` (`server/src/services/storageReconciliationService.js`):
- `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }, { expireAfterSeconds: 0 }`) skips records with `vacuumAt: null`.
- `StorageJournal.confirmOperation` did not set `vacuumAt`, causing reconciled `DELETE_OBJECT` / `DELETE_OBJECTS` records to remain indefinitely.
- `reconciliationPasses` was incremented in `claimForReconciliation` without an upper bound or exponential backoff.
