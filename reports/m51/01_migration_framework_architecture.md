# M51 — Migration Framework Architecture

Created forward-only ESM migration framework under `server/src/migrations/`:
- `migrationErrors.js`: Typed `MigrationError` and `MIGRATION_ERROR_CODES`.
- `migrationChecksum.js`: Deterministic SHA-256 of exact migration file bytes.
- `migrationRegistry.js`: Deterministic discovery (`NNNNNN_description.mjs`), strict contract validation (`id`, `version`, `name`, `requiresTransaction`, `up`), duplicate & order-conflict rejection.
- `migrationHistoryRepository.js`: `SchemaMigration` Mongoose model on `schema_migrations` (`running`, `applied`, `failed`).
- `migrationLockRepository.js`: `MigrationLock` singleton on `schema_migration_locks` (`_id: 'singleton'`, atomic `create` + owner-matched `deleteOne`).
- `migrationRunner.js`: `getMigrationStatus`, `planMigrations`, `runMigrations`.
- `server/scripts/migrate.js`: CLI (`status`, `plan`, `migrate`) with explicit `--db-name`, `MIGRATION_MONGO_URI`, and `--confirm-migrate` safeguards.
- `server/migrations/README.md`: Operator & developer documentation.
