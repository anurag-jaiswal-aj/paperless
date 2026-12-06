# Fencing Architecture Decision

- Added `txFenceSeq` (`Number`, `required: true`, `default: 0`) to `StorageJournalMigrationLease`.
- Replaced read-only `findOne` in `runLeaseFencedTransaction` with conditional `StorageJournalMigrationLease.updateOne` asserting `matchedCount === 1`.
- Forces a WiredTiger write-conflict if another worker steals the lease concurrently.
