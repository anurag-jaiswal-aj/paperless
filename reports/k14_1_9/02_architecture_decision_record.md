# Architecture Decision Record — K.14.1.9

- **Decision:** Use a dedicated `StorageJournalMigrationLedger` (`storage_journal_migration_ledger`, no TTL index) + `StorageJournalMigrationLease` (`storage_journal_migration_leases`) + atomic `withRequiredTransaction` per bounded `_id` batch.
- **Rationale:** Preserves exact `previousVacuumAt` timestamps, prevents duplicate ledger entries, fences stale workers, and keeps `idx_storage_journal_ttl_vacuum` intact for `COMPENSATED`/`ABANDONED`/`CONFIRMED` deletions.
