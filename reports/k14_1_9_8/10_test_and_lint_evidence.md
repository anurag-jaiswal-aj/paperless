# 10 — Test and Lint Evidence

- `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js server/src/services/validateStorageJournalProductionEvidence.test.js server/src/utils/recoveryVerifier.test.js server/src/utils/dbTransaction.test.js`: **111/111 passed** (`3.12s`, `7/7` validator tests).
- `npm run lint`: **0 errors, 0 warnings**.
- `docker compose -f docker-compose.yml config --quiet` & `docker compose -f docker-compose.staging.yml config --quiet`: **Exit 0**.
