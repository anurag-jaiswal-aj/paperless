# Batching, Resume, and Completion Audit

- Bounded batches (`[1, 1000]`) sorted by `{ vacuumAt: 1, _id: 1 }` with `skippedIds` exclusion.
- `missingOrSkippedCount` surfaces `REQUIRES_RECONCILIATION` count, though `runStorageJournalRetentionMigration` returns normally without throwing when `missingOrSkippedCount > 0`.
