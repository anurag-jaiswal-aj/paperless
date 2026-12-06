# 08 — Offline Validator Test Results

**Phase:** K.14.1.9.7  
- `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js server/src/services/validateStorageJournalProductionEvidence.test.js server/src/utils/recoveryVerifier.test.js server/src/utils/dbTransaction.test.js`: **110/110 passed** (`2.79s`, `6/6` validator tests).
- `npm run lint`: **0 errors, 0 warnings**.
- `docker compose -f docker-compose.yml config --quiet` & `docker compose -f docker-compose.staging.yml config --quiet`: **Exit 0**.
