# M60.7.0 — Migration Test Results

- **Command**: `npx vitest run --project server server/src/migrations/schemaCompatibilityGate.test.js server/src/migrations/indexMigration.test.js server/src/migrations/migrationFramework.test.js`
- **Exit code**: `0`
- **Results**: **21/21 passed** (`schemaCompatibilityGate.test.js` 6/6, `indexMigration.test.js` 3/3, `migrationFramework.test.js` 12/12).
