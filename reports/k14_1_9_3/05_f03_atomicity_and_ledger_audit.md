# F-03 Atomicity and Ledger Audit

- **Status:** **CLOSED**. `StorageJournal.updateOne` and `StorageJournalMigrationLedger.updateOne(..., { status: 'VERIFIED' })` execute in the same `session.withTransaction` (`snapshot` / `majority`), preserving exact BSON `Date` in `previousVacuumAt`.
