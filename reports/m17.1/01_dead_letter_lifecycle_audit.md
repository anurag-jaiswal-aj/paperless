# 01 — DEAD_LETTER Lifecycle Audit

- `STORAGE_JOURNAL_STATUS.DEAD_LETTER = 'DEAD_LETTER'` is defined in `server/src/models/storageJournal.js:17` and included in `status.enum`.
- `markDeadLetter` (`storageJournal.js:298-338`) transitions only from `[PENDING, CREATED, DISPATCHED, RECONCILING, AMBIGUOUS]` with `epoch` and `lockedBy` CAS guards, sets `vacuumAt: null`, `quarantinedUntil: null`, `lockedUntil: null`, `lockedBy: null`, retains `errorDetails`, and increments `epoch`.
- `reconcileBatch`, `claimForReconciliation`, `confirmOperation`, and `quiescenceService.js` (`activeStorageQuery`) all exclude `DEAD_LETTER`.
- `getStorageJournalStatusSnapshot()` excludes `DEAD_LETTER` from `oldestUnresolvedAt` and reports `deadLetterCount`.
