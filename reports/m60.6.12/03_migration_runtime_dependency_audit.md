# M60.6.12 — Migration Runtime Dependency Audit (Agent B)

- **Minimum startup files**:
  - `server/src/migrations/schemaCompatibilityGate.js`
  - `server/src/migrations/migrationRegistry.js`
  - `server/src/migrations/migrationChecksum.js`
  - `server/src/migrations/migrationErrors.js`
  - `server/src/migrations/indexMigrationHelper.js`
  - `server/migrations/000001_baseline_indexes.mjs`
- **Path resolution**: `schemaCompatibilityGate.js` resolves `path.resolve(__dirname, '../../migrations')` -> `/app/migrations`. `000001_baseline_indexes.mjs` imports `../src/migrations/indexMigrationHelper.js`.
- **Permissions**: Read-only access for `node` (`1000:1000`).
