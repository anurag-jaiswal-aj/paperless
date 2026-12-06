# Agent E — Independent Final Red-Team Review (Phase K.14.1.9.4.1)

**Verdict:** `K.14.1.9.4.1 ACCEPTED — READY FOR SEPARATE GIT CHECKPOINT REVIEW`

## 1. Scope & Verification
- **Mode:** Strictly read-only audit; no source, test, config, doc, or existing report files were modified, and no `--apply` migration was executed.
- **Test Execution:**
  - Command: `npm test -- server/src/services/storageJournalRetentionMigrationService.test.js server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js`
  - Result: **2 test files passed, 15/15 tests passed** (`migrateHistoricalStorageJournalRetentionCli.test.js`: 6/6; `storageJournalRetentionMigrationService.test.js`: 9/9 on `MongoMemoryReplSet`).

## 2. Red-Team Challenge Findings

### 2.1 Stale-Worker Fencing
- `runLeaseFencedTransaction` (`server/src/services/storageJournalRetentionMigrationService.js`) wraps every batch in `session.withTransaction` with `readPreference: 'primary'`, `readConcern: { level: 'snapshot' }`, and `writeConcern: { w: 'majority' }`.
- The first operation inside the transaction is a conditional `StorageJournalMigrationLease.updateOne` filtering on `{ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }` and incrementing `txFenceSeq`.
- If `matchedCount !== 1`, `MigrationLeaseError('LEASE_LOST')` is thrown, aborting the transaction before any `StorageJournal` or `StorageJournalMigrationLedger` writes commit.
- **Result:** Pass. An old worker cannot commit after lease takeover.

### 2.2 Lease Takeover Serialization (WiredTiger Write-Conflict)
- Because `StorageJournalMigrationLease.updateOne` performs an actual write (`$set: { renewedAt: now }`, `$inc: { txFenceSeq: 1 }`) on the shared lease document `_id: 'storage_journal_retention_migration'` inside the snapshot transaction, WiredTiger acquires a document-level write lock.
- A concurrent `findOneAndUpdate` takeover on the same document cannot both commit alongside an in-flight transaction; WiredTiger raises a `WriteConflict`, forcing `withTransaction` to abort/retry, at which point the stale worker observes `matchedCount === 0` and aborts with `LEASE_LOST`.
- **Result:** Pass.

### 2.3 Transaction Retry Safety & Stale Release/Renewal Protection
- **Retry safety:** `txMigratedIds` and `txSkippedIds` are freshly allocated per `withTransaction` callback invocation, and all writes are guarded by `{ _id, status: COMMITTED, vacuumAt: { $type: 'date' } }` or `{ migrationId, journalId }`.
- **Stale renewal:** `renewMigrationLease` filters on `{ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch, expiresAt: { $gt: now } }` and throws `MigrationLeaseError('LEASE_LOST')` if not matched.
- **Stale release:** `releaseMigrationLease` filters on `{ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch }`, preventing a stale worker from deleting a successor's lease.
- **Result:** Pass.

### 2.4 CLI Validation Before Connection & Dry-Run Zero-Write Behavior
- `scripts/migrateHistoricalStorageJournalRetention.js` invokes `parseCliArgs(process.argv.slice(2))` before checking `MONGO_URI`, before importing `mongoose` or the migration service, and before `mongoose.connect(mongoUri)`.
- `parseCliArgs` fails closed on unknown flags, `=` syntax, positional arguments, duplicate flags, missing/empty values, conflicting `--apply`/`--dry-run`, `--allow-production` without `--apply`, non-`storage_operations` `--target-collection`, invalid `--batch-size`, and `--apply` without `--database` and `--migration-id`.
- Dry-run mode (`!isApply`) executes only `aggregate`, `countDocuments`, and `listCollections` with zero writes.
- **Result:** Pass.

### 2.5 Preservation of F-01 and F-03 Guarantees
- **F-01 (TTLMonitor race):** Re-reading each document inside the snapshot transaction detects concurrent deletion/mutation and records `REQUIRES_RECONCILIATION` (`JOURNAL_MISSING_OR_CHANGED_BEFORE_TX`) instead of `VERIFIED`.
- **F-03 (Stage D provenance):** Migrated `COMMITTED` records retain `status: COMMITTED` and provenance fields with `vacuumAt: null`, passing `verifyRecoverySet(..., { enforceTwoWayReconciliation: true })` with zero journal reconciliation errors.
- **Result:** Pass.
