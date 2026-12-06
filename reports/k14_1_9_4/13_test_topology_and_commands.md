# Test Topology and Commands

- **Command:** `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js server/src/utils/recoveryVerifier.test.js server/src/utils/dbTransaction.test.js && npm run lint && docker compose -f docker-compose.yml config --quiet && docker compose -f docker-compose.staging.yml config --quiet`
- **Exit Code:** `0`
- **Result:** `104/104 passed` across `4` test files (`3.00s`), `npm run lint` `exit 0`, Compose validation `exit 0`.
- **Topology:** `MongoMemoryReplSet` (disposable replica set) for migration service tests; in-memory/mocked for CLI, verifier, and transaction unit tests.
