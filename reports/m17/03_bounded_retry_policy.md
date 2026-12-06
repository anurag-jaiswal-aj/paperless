# 03 — Bounded Retry Policy

- Centralized `RECONCILIATION_RETRY_POLICY` (`MAX_RECONCILIATION_PASSES = 10`, `BASE_BACKOFF_MS = 5000`, `MAX_BACKOFF_MS = 300000`, `DELETE_VACUUM_RETENTION_MS = 7 days`) in `server/src/services/storageReconciliationService.js`.
- Implemented deterministic `computeBackoffDelayMs(attempt, { baseDelayMs, maxDelayMs })` with `min(base * 2^(attempt - 1), max)` and injectable `now`.
- On error below `maxReconciliationPasses`, `reconcileRecord` transitions `RECONCILING` → `AMBIGUOUS` with `quarantinedUntil` and releases `lockedUntil`/`lockedBy`. At `maxReconciliationPasses`, it calls `StorageJournal.markDeadLetter`.
