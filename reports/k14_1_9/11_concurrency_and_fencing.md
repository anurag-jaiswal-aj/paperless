# Concurrency and Fencing

- `StorageJournalMigrationLease` (`_id: 'storage_journal_retention_migration'`) enforces single-owner execution with monotonic `fenceEpoch` and `expiresAt`.
- Lease ownership is re-verified inside `withRequiredTransaction` before every batch commit.
