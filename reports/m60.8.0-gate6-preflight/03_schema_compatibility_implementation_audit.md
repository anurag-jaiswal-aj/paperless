# M60.8.0 — Schema Compatibility Implementation Audit (Agent B)

- `checkSchemaCompatibility()` (`server/src/migrations/schemaCompatibilityGate.js:67-213`) runs at startup inside `startServer()` (`server/src/server.js:1002-1032`).
- `INDEX_MANAGEMENT_MODE=managed` sets `autoIndex: false` in `connectDB()` and forces `SCHEMA_COMPATIBILITY_MODE=enforce`.
- Fails closed (`exitFn(1)`) on missing/empty `schema_migrations` (in `enforce`), pending migrations, active `schema_migration_locks`, `running`/`failed` status, checksum mismatch, or non-expand `UNKNOWN_MIGRATION`.
- Currently `docker-compose.staging.yml` does not set `INDEX_MANAGEMENT_MODE` or `SCHEMA_COMPATIBILITY_MODE` (defaults to `legacy`).
