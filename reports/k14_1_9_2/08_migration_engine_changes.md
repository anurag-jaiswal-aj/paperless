# Migration Engine Changes

- `server/src/services/storageJournalRetentionMigrationService.js`: Added `runLeaseFencedTransaction`, `{ vacuumAt: 1, _id: 1 }` sort, in-tx `StorageJournal.findOne` re-read, `matchedCount === 1` check, `REQUIRES_RECONCILIATION` on missing doc, and atomic `VERIFIED` ledger write.
