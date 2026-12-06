# Batching and Restart Recovery

- Uses `_id > lastProcessedId` keyset pagination (`batchSize` in `[1, 1000]`).
- Mid-flight crash between batches resumes cleanly without duplicate ledger entries (`storageJournalRetentionMigrationService.test.js:150-185`).
