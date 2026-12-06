# Test Evidence — K.14.1.9.2

- **Command:** `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/utils/recoveryVerifier.test.js server/src/utils/dbTransaction.test.js && npm run lint && docker compose -f docker-compose.yml config --quiet && docker compose -f docker-compose.staging.yml config --quiet`
- **Exit Code:** `0`
- **Result:** `98 passed (98)` across `3` test files (`9/9` `storageJournalRetentionMigrationService.test.js` on `MongoMemoryReplSet`, `72/72` `recoveryVerifier.test.js`, `17/17` `dbTransaction.test.js`) in `2.92s`.
- **Lint:** `npm run lint` -> Exit Code `0` (0 errors, 0 warnings).
- **Compose:** Both `docker compose config --quiet` -> Exit Code `0`.
