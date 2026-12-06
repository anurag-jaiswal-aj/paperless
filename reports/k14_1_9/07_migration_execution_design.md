# Migration Execution Design

- **Engine:** `server/src/services/storageJournalRetentionMigrationService.js`
- **CLI:** `scripts/migrateHistoricalStorageJournalRetention.js`
- **Default:** `DRY_RUN` (zero writes, no ledger/lease creation).
- **Apply:** Bounded `_id` progression (`batchSize` in `[1, 1000]`, default `500`), lease-fenced, transactional, post-batch verified.
