# M60.6.12 — Regression Test and M59 Race Analysis (Agent C)

- **Command**:
  `npx vitest run --project server server/src/config/dockerNetworkConnectivity.test.js server/src/migrations/schemaCompatibilityGate.test.js server/src/migrations/migrationFramework.test.js server/src/migrations/indexMigration.test.js`
- **Exit code**: `1` (`68 passed | 1 failed (69)`, `0 skipped`)
  - `dockerNetworkConnectivity.test.js`: **48/48 passed** (including block `4b` protecting against missing `/app/migrations`)
  - `schemaCompatibilityGate.test.js`: **6/6 passed**
  - `indexMigration.test.js`: **3/3 passed**
  - `migrationFramework.test.js`: **11/12 passed** (1 pre-existing M59 race failure: `History owner mismatch for '000001_m59_test': expected 'runner-1', found 'runner-2'` at `migrationFramework.test.js:616`, unrelated to M60.6.9).
