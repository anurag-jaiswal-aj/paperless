# F-03 Atomicity Regression

- Preserved: `StorageJournal.updateOne` (`vacuumAt: null`) and `StorageJournalMigrationLedger.updateOne` (`VERIFIED`) execute atomically in the same `session.withTransaction` (`snapshot` / `majority`).
