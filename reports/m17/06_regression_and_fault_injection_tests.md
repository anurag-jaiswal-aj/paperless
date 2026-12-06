# 06 — Regression and Fault-Injection Tests

Added `server/src/services/storageReconciliationService.m17.test.js` (5 tests, `MongoMemoryReplSet` + mocked `storageAdapter`):
- `computeBackoffDelayMs` exponential growth, clamping, and extreme/invalid attempt values.
- `reconcileDelete` assigning `vacuumAt` on 404 and post-delete confirmation, while `PUT_OBJECT` `confirmOperation` leaves `vacuumAt: null`.
- Bounded retry (`AMBIGUOUS` + deterministic `quarantinedUntil`) and `DEAD_LETTER` exhaustion at `maxReconciliationPasses`.
- `getStorageJournalStatusSnapshot` bounded counts, zero sensitive-data exposure, and DB-failure graceful degradation.
