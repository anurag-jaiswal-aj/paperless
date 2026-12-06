# Migration Lease and Fencing

- `StorageJournalMigrationLease` (`ownerId`, monotonic `fenceEpoch`, `expiresAt`) is validated inside `withRequiredTransaction` (`lines 261-271`), preventing stale workers from mutating `StorageJournal` or `StorageJournalMigrationLedger` after takeover.
