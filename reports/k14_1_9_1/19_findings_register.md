# Findings Register

1. **F-02 (`CRITICAL`):** `scripts/migrateHistoricalStorageJournalRetention.js` in `production`/`staging` will fail on batch 1 with `InstanceFencedError` (`dbTransaction.js:254-372`) because `withRequiredTransaction` requires an active `InstanceLease`, which a standalone CLI process does not hold.
2. **F-01 (`HIGH`):** `TTLMonitor` deleting a `COMMITTED` record between batch discovery (`line 252`) and `withRequiredTransaction` (`line 259`) causes `StorageJournal.updateOne` to return `matchedCount: 0` (silently ignored) and post-batch `countDocuments` to return `0`, marking a deleted record's ledger entry `VERIFIED`. Also `{ _id: 1 }` sorting does not prioritize expired `vacuumAt` records.
3. **F-03 (`MEDIUM`):** `StorageJournalMigrationLedger.updateMany` (`VERIFIED`) runs outside `withRequiredTransaction`, leaving a crash window where `StorageJournal.vacuumAt` is `null` while the ledger remains `LEDGER_RECORDED`.
4. **F-04 (`LOW`):** `storageJournalRetentionMigrationService.test.js` lacks simultaneous `Promise.all` lease-race and expired-lease takeover tests.
