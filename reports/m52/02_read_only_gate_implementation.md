# M52 — Read-Only Gate Implementation

- Created [schemaCompatibilityGate.js](file:///Users/anurag/Developer/paperless/server/src/migrations/schemaCompatibilityGate.js) (`resolveCompatibilityMode`, `checkSchemaCompatibility`, `COMPATIBILITY_MODES`, `COMPATIBILITY_RESULTS`).
- Uses `db.listCollections(..., { nameOnly: true })` and raw `db.collection(...)` reads; never creates `schema_migrations`, `schema_migration_locks`, indexes, or documents, and never runs migrations.
