# Test Topology and Evidence

- **Command:** `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/utils/recoveryVerifier.test.js server/src/utils/dbTransaction.test.js && npm run lint && docker compose -f docker-compose.yml config --quiet && docker compose -f docker-compose.staging.yml config --quiet`
- **Exit Code:** `0`
- **Result:** `98/98` passed (`9/9` `storageJournalRetentionMigrationService.test.js` on `MongoMemoryReplSet`, `72/72` `recoveryVerifier.test.js`, `17/17` `dbTransaction.test.js`) in `3.73s`.
- **Lint & Compose:** `exit 0`.
