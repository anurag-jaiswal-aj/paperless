# 06 — Observability Audit

- `getStorageJournalStatusSnapshot()` (`storageReconciliationService.js:695-775`) runs two bounded `StorageJournal.aggregate(..., { maxTimeMS: 2000 })` queries.
- Accurately reports `countsByStatus`, `quarantinedCount`, `lockedCount`, `confirmedAwaitingVacuumCount`, `deadLetterCount`, `oldestUnresolvedAt` (excluding `CONFIRMED` and `DEAD_LETTER`), and `lastReconciliationAt`.
- Never exposes raw storage keys, buckets, `errorDetails`, or credentials, and degrades gracefully to `{ ok: false, error: 'SNAPSHOT_UNAVAILABLE', countsByStatus: {} }` on DB error.
