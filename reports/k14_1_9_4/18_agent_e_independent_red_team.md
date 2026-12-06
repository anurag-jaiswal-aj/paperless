# Agent E — Independent Red-Team Review (Phase K.14.1.9.4)

**Verdict:** `K.14.1.9.4 ACCEPTED — READY FOR SEPARATE OPERATIONAL REVIEW`

**Audit Mode:** Strictly read-only inspection of source and test files, plus read-only execution of the Vitest unit/integration suites (`MongoMemoryReplSet`). No source, test, config, or doc files were modified, and no `--apply` migration was executed.

---

## 1. Test Verification

Executed:
```bash
npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js
```

Observed results:
- `server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js`: **6/6 passed**
- `server/src/services/storageJournalRetentionMigrationService.test.js`: **9/9 passed** (on `MongoMemoryReplSet`)
- Total: **15/15 passed**

---

## 2. Red-Team Challenge Findings

### Challenge 1: Conditional `StorageJournalMigrationLease` Mutation in Every Protected Transaction
**Status:** PASS

- `runLeaseFencedTransaction` in `server/src/services/storageJournalRetentionMigrationService.js` (lines 150–168) is the sole transaction wrapper for `APPLY` mode batches (lines 279–378) and runs with `readPreference: 'primary'`, `readConcern: { level: 'snapshot' }`, and `writeConcern: { w: 'majority' }`.
- The first operation inside `runLeaseFencedTransaction` (lines 283–295) is:
  - `StorageJournalMigrationLease.updateOne` filtering on `_id: MIGRATION_LEASE_ID`, `ownerId`, `fenceEpoch: lease.fenceEpoch`, and `expiresAt: { $gt: now }`,
  - atomically setting `renewedAt: now` and incrementing `txFenceSeq` (`$inc: { txFenceSeq: 1 }`) within `{ session }`.
- `txFenceSeq` is defined in `server/src/models/storageJournalMigrationLease.js` (lines 48–52) as `Number`, `required: true`, `default: 0`.
- Immediately following `updateOne` (lines 297–299), `leaseFenceRes.matchedCount !== 1` throws `MigrationLeaseError('Migration lease lost before transaction commit.', 'LEASE_LOST')`, aborting the transaction.

### Challenge 2: Can Worker A Commit After Worker B Takes Over?
**Status:** PASS (Cannot Commit)

- If Worker B's lease takeover (`acquireMigrationLease` via `findOneAndUpdate`, incrementing `fenceEpoch`) commits before Worker A's `StorageJournalMigrationLease.updateOne` executes, Worker A's `updateOne` matches `0` documents (`matchedCount !== 1`) and aborts with `MigrationLeaseError`.
- If Worker A's `updateOne` is already in-flight inside its WiredTiger snapshot transaction when Worker B's takeover commits, WiredTiger write-conflict detection on the shared `StorageJournalMigrationLease` document prevents Worker A from committing stale writes; any retry via `withTransaction` re-evaluates `updateOne`, observes `matchedCount === 0`, and throws `MigrationLeaseError`.

### Challenge 3: Strict CLI Argument Rejection Before Any DB Connection
**Status:** PASS

- In `scripts/migrateHistoricalStorageJournalRetention.js`, `main()` invokes `parseCliArgs(process.argv.slice(2))` at line 107, prior to checking `MONGO_URI` (line 108), dynamically importing `mongoose` (line 114), or calling `mongoose.connect(mongoUri)` (line 118).
- `parseCliArgs` rejects positional/short arguments, `=` flag syntax, unknown flags, duplicate flags, missing/empty/flag-like values, non-integer or out-of-range `--batch-size` (`[1, 1000]`), conflicting `--apply` + `--dry-run`, `--allow-production` without `--apply`, `--target-collection !== 'storage_operations'`, and `--apply` without `--database` or `--migration-id`, throwing `CliArgumentError` synchronously.

### Challenge 4: Closure of F-01, F-03, and F-04
**Status:** PASS (All Remain Closed)

- **F-01 (TTLMonitor deletion race):** Closed. Inside `runLeaseFencedTransaction` (lines 306–334), each record is re-read with `StorageJournal.findOne({ _id: doc._id, status: STORAGE_JOURNAL_STATUS.COMMITTED, vacuumAt: { $type: 'date' } }).session(session)`. Missing/changed records are recorded in `StorageJournalMigrationLedger` as `REQUIRES_RECONCILIATION` (`JOURNAL_MISSING_OR_CHANGED_BEFORE_TX`) rather than `VERIFIED`.
- **F-03 (Strict CLI parsing):** Closed. Verified by `parseCliArgs` implementation and 6/6 CLI tests.
- **F-04 (Lease takeover & in-transaction fencing):** Closed. Verified by `acquireMigrationLease` (`fenceEpoch` increment), `runLeaseFencedTransaction` (`txFenceSeq` conditional `updateOne` + `matchedCount === 1`), and the `MongoMemoryReplSet` takeover/concurrency tests.
