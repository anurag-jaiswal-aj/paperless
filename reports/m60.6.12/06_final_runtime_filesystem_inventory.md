# M60.6.12 — Final Runtime Filesystem Inventory

Inspected offline via `docker image save` (no container created or started).

- **Layer `blobs/sha256/2e638aa8b51936c92bacb2408b0ebde497c5a273815c381fd51a7b870513ccb3`**:
  - `0o755 1000:1000 app/migrations`
  - `0o644 1000:1000 app/migrations/000001_baseline_indexes.mjs`
  - `0o644 1000:1000 app/migrations/README.md`
- **Layer `blobs/sha256/4fc6d671bc2b5c6e3a58cde92bccad23f5fa2c6dd951e0f05070af854b641136`**:
  - `0o755 1000:1000 app/src/migrations`
  - `0o644 1000:1000 app/src/migrations/indexMigrationHelper.js`
  - `0o644 1000:1000 app/src/migrations/migrationChecksum.js`
  - `0o644 1000:1000 app/src/migrations/migrationErrors.js`
  - `0o644 1000:1000 app/src/migrations/migrationRegistry.js`
  - `0o644 1000:1000 app/src/migrations/schemaCompatibilityGate.js`
  - (plus `migrationRunner.js`, repositories, and test files)
