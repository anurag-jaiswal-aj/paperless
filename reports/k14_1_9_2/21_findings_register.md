# Findings Register — K.14.1.9.2

- **F-01 (`TTLMonitor` race & ghost `VERIFIED`):** **CLOSED** (in-tx re-read, `matchedCount === 1`, `REQUIRES_RECONCILIATION`, `{ vacuumAt: 1, _id: 1 }` sort).
- **F-02 (Standalone CLI `InstanceFencedError`):** **CLOSED** (`runLeaseFencedTransaction` fenced by `StorageJournalMigrationLease`).
- **F-03 (Non-atomic `VERIFIED`):** **CLOSED** (`VERIFIED` written inside the same atomic transaction).
- **F-04 (Missing concurrency & zero-match tests):** **CLOSED** (`Promise.all`, expired-lease takeover, stale-owner, and `TTLMonitor`-deletion tests added and passing).
