# Findings Register

- **F-02 (`CRITICAL` — Blocking):** `runLeaseFencedTransaction` (`storageJournalRetentionMigrationService.js:281-286`) only *reads* `StorageJournalMigrationLease` (`findOne`) under `snapshot` isolation rather than conditionally *mutating* it (`updateOne`), allowing a stale worker to commit if Worker B steals the lease after Worker A's snapshot read.
- **F-05 (`MEDIUM` — Non-blocking / Recommended):** `parseArgs` in `scripts/migrateHistoricalStorageJournalRetention.js` silently ignores unknown/malformed flags.
- **F-01, F-03, F-04:** **CLOSED**.
