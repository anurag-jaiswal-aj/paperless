# Migration Ledger Design

- **Model:** `StorageJournalMigrationLedger` (`server/src/models/storageJournalMigrationLedger.js`)
- **Collection:** `storage_journal_migration_ledger` (no TTL index)
- **Fields:** `migrationId`, `migrationVersion`, `journalId`, `operationId`, `originalStatus`, `previousVacuumAt`, `status`, `migratedAt`, `verifiedAt`.
- **Unique Index:** `{ migrationId: 1, journalId: 1 }` (`idx_migration_ledger_unique_doc`).
