# Architecture Decision Record — K.14.1.9.2

- Replaced `withRequiredTransaction` in `storageJournalRetentionMigrationService.js` with `runLeaseFencedTransaction` fenced by `StorageJournalMigrationLease` (`ownerId` + `fenceEpoch`) inside `snapshot`/`majority` transactions.
- Moved `VERIFIED` ledger status update inside the same atomic transaction as `StorageJournal.vacuumAt = null`.
- Added in-transaction `StorageJournal.findOne` re-read + `matchedCount === 1` assertion + `REQUIRES_RECONCILIATION` handling for `TTLMonitor`-deleted records.
