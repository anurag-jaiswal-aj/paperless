# 05 — Observability Implementation

- Added `StorageReconciliationService.getStorageJournalStatusSnapshot(options)` using bounded `StorageJournal.aggregate` (`maxTimeMS: 2000`).
- Reports `countsByStatus`, `quarantinedCount`, `lockedCount`, `confirmedAwaitingVacuumCount`, `deadLetterCount`, `oldestUnresolvedAt`, and `lastReconciliationAt`.
- Excludes raw storage keys, buckets, `errorDetails`, and credentials; degrades gracefully to `{ ok: false, error: 'SNAPSHOT_UNAVAILABLE', countsByStatus: {} }` on DB errors.
