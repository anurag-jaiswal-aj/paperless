# Transaction and Atomicity Design

- `runLeaseFencedTransaction` executes `mongoose.connection.startSession()` + `session.withTransaction(..., { readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })`.
- Lease check, `StorageJournal` re-read, `StorageJournal.updateOne`, and `StorageJournalMigrationLedger` (`VERIFIED`) upsert all execute atomically in the same session.
