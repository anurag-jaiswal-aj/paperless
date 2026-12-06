# Migration Ledger Integrity

- `StorageJournalMigrationLedger` (`storage_journal_migration_ledger`) has no TTL index and enforces uniqueness on `{ migrationId: 1, journalId: 1 }`.
- Ghost `VERIFIED` entries can be created if `TTLMonitor` deletes a record between discovery and transaction commit (Finding F-01).
