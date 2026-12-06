# M60.6.10 — M59 Test Failure Investigation (Agent C)

- **Failing test**: `Migration Framework — MongoMemoryReplSet Integration > M59: supports lock-only and applied-stale-lock recovery, rejects legacy ambiguous locks, and serializes concurrent runMigrations` (`server/src/migrations/migrationFramework.test.js:549-624`)
- **Error**: `MigrationError: History owner mismatch for '000001_m59_test': expected 'runner-1', found 'runner-2'` (`server/src/migrations/migrationRunner.js:406`, called from `migrationFramework.test.js:616`).
- **Root cause**: Pre-existing intermittent race condition in `migrationFramework.test.js:591-594` (`Promise.allSettled` between `runner-1` and `runner-2`) followed by hardcoded `expectedOwnerId: 'runner-1'` at lines 610–621. Completely unrelated to M60.6.9.
- **Independent runs**:
  - `npx vitest run --project server server/src/migrations/migrationFramework.test.js`: **12/12 passed**
  - `npx vitest run --project server server/src/config/dockerNetworkConnectivity.test.js server/src/migrations/schemaCompatibilityGate.test.js server/src/migrations/indexMigration.test.js`: **57/57 passed** (`48` + `6` + `3`)
