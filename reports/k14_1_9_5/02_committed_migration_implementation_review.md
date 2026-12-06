# 02 — Committed Migration Implementation Review

**Phase:** K.14.1.9.5  
**Commit:** `2e30fe43eb79c3373475dbf78040690533d94845`

---

## 1. Architecture Summary

- **Service:** `server/src/services/storageJournalRetentionMigrationService.js` (`runStorageJournalRetentionMigration`, `runLeaseFencedTransaction`, `acquireMigrationLease`, `renewMigrationLease`, `releaseMigrationLease`, `verifyTargetCollectionAndIndex`).
- **Lease Model:** `server/src/models/storageJournalMigrationLease.js` (`StorageJournalMigrationLease`, `_id: 'storage_journal_retention_migration'`, `ownerId`, `fenceEpoch`, `txFenceSeq`, `expiresAt`).
- **Ledger Model:** `server/src/models/storageJournalMigrationLedger.js` (`StorageJournalMigrationLedger`, unique index `idx_migration_ledger_unique_doc` on `{ migrationId: 1, journalId: 1 }`, no TTL index).
- **CLI:** `scripts/migrateHistoricalStorageJournalRetention.js` (`parseCliArgs`, `CliArgumentError`, `main`).

## 2. Source-Verified Guarantees

1. **Eligibility:** `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` on `storage_operations`.
2. **Permanent Retention:** `$set: { vacuumAt: null }` inside `runLeaseFencedTransaction` (`readConcern: 'snapshot'`, `writeConcern: { w: 'majority' }`).
3. **Transactional Fencing:** First op in every transaction is `StorageJournalMigrationLease.updateOne` matching `_id`, `ownerId`, `fenceEpoch`, `expiresAt > now`, incrementing `txFenceSeq` (`matchedCount === 1`).
4. **Evidence Preservation:** `previousVacuumAt`, `originalStatus`, `operationId`, `migrationId`, `migratedAt` written via `$setOnInsert`. Missing/changed docs recorded as `REQUIRES_RECONCILIATION`.
5. **Post-Batch Verification:** `StorageJournal.countDocuments({ _id: { $in: migratedIds }, status: 'COMMITTED', vacuumAt: null }) === migratedIds.length`.

## 3. Identified Limitations

- Sequential 3 round-trips/doc inside `runLeaseFencedTransaction` (keep `--batch-size <= 500`).
- `expiresAt > now` uses Node.js client clock `new Date()`.
- `skippedIds` is in-memory only; resets on process restart.
