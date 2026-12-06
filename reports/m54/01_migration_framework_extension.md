# M54 — Migration Framework Extension

- `migrationRunner.js` supports `requiresTransaction: false` without starting a MongoDB transaction, while preserving `schema_migrations` history (`running` -> `applied` / `failed`), SHA-256 checksums, `schema_migration_locks` singleton locking, and fail-closed error handling.
- Added [indexMigrationHelper.js](file:///Users/anurag/Developer/paperless/server/src/migrations/indexMigrationHelper.js) (`ensureCollectionIndex`) for idempotent index creation, duplicate-data preflight, and conflict detection.
