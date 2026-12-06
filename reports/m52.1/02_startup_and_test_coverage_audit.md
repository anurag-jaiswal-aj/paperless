# M52.1 — Startup & Test Coverage Audit

- `server/src/server.js:991-1019` runs `checkSchemaCompatibility` after `connectDB` and `acquireInstanceLease`, and before `initializeQuiescence`, background workers, and `app.listen`.
- `schemaCompatibilityGate.test.js` (3/3) and `migrationFramework.test.js` (6/6) cover `legacy`/`enforce` modes, read-only `listCollections` proof, `MIGRATION_LOCKED`, `MIGRATION_RUNNING`, `MIGRATION_FAILED`, `CHECKSUM_MISMATCH`, `UNKNOWN_MIGRATION`, and `MIGRATION_REQUIRED`.
