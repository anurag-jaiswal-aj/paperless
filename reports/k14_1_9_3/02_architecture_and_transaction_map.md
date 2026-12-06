# Architecture and Transaction Map

- `runLeaseFencedTransaction` (`storageJournalRetentionMigrationService.js:150-168`): `mongoose.connection.startSession()` + `session.withTransaction(..., { readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })`.
- Touches `storage_journal_migration_leases` (currently read-only `findOne` — gap!), `storage_operations` (`findOne` + `updateOne`), and `storage_journal_migration_ledger` (`updateOne` upsert).
