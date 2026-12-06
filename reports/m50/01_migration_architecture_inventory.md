# M50 — Migration Architecture Inventory

## 1. Summary
Paperless **does not** have a general-purpose database migration framework. Schema evolution currently relies on Mongoose model definitions (`autoIndex: true` by default) and one-off ad hoc data migration code (`server/src/services/storageJournalRetentionMigrationService.js`).

## 2. Inventory

| Component | Current implementation | Location | Assessment |
|---|---|---|---|
| Migration runner | None (no `migrate-mongo`, `umzug`, or custom CLI runner) | `server/package.json`, `server/src/server.js` | **NOT IMPLEMENTED** |
| Version tracking | None for general schema migrations (`storage_journal_migration_ledger` is specific to StorageJournal TTL) | `server/src/models/storageJournalMigrationLedger.js` | **NOT IMPLEMENTED** |
| Migration ordering | None | N/A | **NOT IMPLEMENTED** |
| Idempotency | Only in the ad hoc StorageJournal retention migration (`storageJournalMigrationLease.js`) | `server/src/services/storageJournalRetentionMigrationService.js` | **PARTIAL (AD HOC)** |
| Failure recovery | No general interrupted-migration detection or recovery | `server/src/server.js` | **NOT IMPLEMENTED** |
| Migration testing | Tests exist only for the ad hoc StorageJournal retention migration | `server/src/services/storageJournalRetentionMigrationService.test.js` | **PARTIAL (AD HOC)** |
| Rollback support | None (image-only rollback only valid when no schema/data migration occurred) | `docs/operations/self-hosting-runbook.md` | **NOT IMPLEMENTED** |
| Deployment integration | `server` startup enforces `acquireInstanceLease` (`replicas: 1`) but performs no schema/migration version check | `server/src/server.js`, `docker-compose.yml` | **UNSAFE FOR SCHEMA CHANGES** |
