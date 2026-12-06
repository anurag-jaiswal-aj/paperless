# TTLMonitor Race Audit

- Batch discovery (`storageJournalRetentionMigrationService.js:252`) sorts by `{ _id: 1 }` rather than `{ vacuumAt: 1 }` and runs outside `withRequiredTransaction`.
- If `TTLMonitor` deletes a record before `withRequiredTransaction` (`line 259`), `StorageJournal.updateOne` (`lines 291-299`) silently matches `0` docs, and post-batch `countDocuments` (`lines 307-311`) returns `0`, falsely marking the ledger entry `VERIFIED`.
