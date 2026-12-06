# M57 — Architecture & Contracts

M57 implements three framework capabilities on top of M51–M55:
1. **Compatibility Metadata (`phase`, `backwardCompatible`)**: Validated at registration (`migrationRegistry.js`), persisted in `schema_migrations` (`migrationHistoryRepository.js`, `migrationRunner.js`), and enforced by `schemaCompatibilityGate.js`.
2. **Optional `verify()` Postcondition Hook**: Validated at registration, executed after `up()` and before `status: 'applied'` is persisted in both `runMigrations` and `resumeMigration`.
3. **Resumable Nontransactional Checkpoints (`migration_checkpoints`)**: Durable, checksum-bound checkpoints (`migrationCheckpointRepository.js`) with explicit `resumeMigration` and `node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate`.
