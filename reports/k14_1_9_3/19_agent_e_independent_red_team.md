# Phase K.14.1.9.3 — Independent Red-Team Audit (Agent E)

**Verdict:** `K.14.1.9.3 PARTIALLY ACCEPTED — CLOSURE REQUIRED`

**Scope:** Strictly read-only audit of:
- `server/src/services/storageJournalRetentionMigrationService.js`
- `server/src/models/storageJournalMigrationLease.js`
- `server/src/models/storageJournalMigrationLedger.js`
- `scripts/migrateHistoricalStorageJournalRetention.js`
- `server/src/services/storageJournalRetentionMigrationService.test.js`
- `docs/operations/storage-journal-retention-migration.md`

**Test Verification:** Executed `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js` (9/9 tests passed on disposable replica set). No `--apply` migration was executed and no source, test, config, or doc files were modified.

---

## Executive Summary

The core migration design—dry-run default, production/database/collection/index safeguards, `{ vacuumAt: 1, _id: 1 }` ordering, in-transaction `TTLMonitor` deletion detection (`REQUIRES_RECONCILIATION`), and atomic journal + `VERIFIED` ledger updates inside a `snapshot`/`majority` transaction—is sound.

However, **two closure items** are required before operational sign-off:
1. **Blocking (Fencing):** `runLeaseFencedTransaction` only *reads* `StorageJournalMigrationLease` (`findOne`, lines 281–286) under `snapshot` isolation rather than conditionally *mutating* it (`updateOne`). A stalled worker whose lease expires after its snapshot read can still commit stale writes after a new worker has acquired the lease.
2. **Non-Blocking / Hardening (CLI):** `parseArgs` in `scripts/migrateHistoricalStorageJournalRetention.js` (lines 8–40) silently ignores unknown or malformed flags (e.g., typos or missing values).

---

## Detailed Red-Team Findings

### 1. Stale-Worker Fencing (`StorageJournalMigrationLease`) — **BLOCKING**
- **Location:** `server/src/services/storageJournalRetentionMigrationService.js` lines 150–168 (`runLeaseFencedTransaction`) and lines 279–290 (`StorageJournalMigrationLease.findOne`).
- **Issue:** `runLeaseFencedTransaction` runs with `readConcern: { level: 'snapshot' }` and `writeConcern: { w: 'majority' }`. Inside the transaction callback, it checks the lease with `StorageJournalMigrationLease.findOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }).session(session)`.
- **Why this fails under concurrency:** In MongoDB/WiredTiger `snapshot` isolation, a `findOne` read does not acquire a write lock or participate in write-conflict detection at commit time. If Worker A executes `findOne` while its lease is valid, then stalls (GC pause, network delay) while its lease expires and Worker B acquires the lease (`fenceEpoch` incremented via `findOneAndUpdate`), Worker A's subsequent writes to `storage_operations` and `storage_journal_migration_ledger` will **not** trigger a WiredTiger `WriteConflict` on the lease document and can commit after Worker B has taken over.
- **Required Closure:** Replace the read-only `findOne` inside `runLeaseFencedTransaction` with a conditional write on `StorageJournalMigrationLease` (e.g., `updateOne` matching `{ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }` with `$set: { renewedAt: now }` and `{ session }`), asserting `matchedCount === 1` (throwing `MigrationLeaseError` otherwise). This forces WiredTiger to abort Worker A's transaction with `WriteConflict` if Worker B modifies the lease document after Worker A's snapshot timestamp.

### 2. `TTLMonitor` Evidence Preservation — **PASS**
- **Location:** `server/src/services/storageJournalRetentionMigrationService.js` lines 272, 297–342.
- **Verification:**
  - Batch discovery sorts by `{ vacuumAt: 1, _id: 1 }`, prioritizing expired/imminent records.
  - Each document is re-read inside the `snapshot` transaction (`StorageJournal.findOne({ _id: doc._id, status: 'COMMITTED', vacuumAt: { $type: 'date' } }).session(session)`).
  - If missing or changed (e.g., deleted by `TTLMonitor` between discovery and transaction), the ledger is upserted with `status: MIGRATION_LEDGER_STATUS.REQUIRES_RECONCILIATION` and `lastError: 'JOURNAL_MISSING_OR_CHANGED_BEFORE_TX'`, and the ID is added to `skippedIds` (`$nin`) to prevent infinite loops.
  - Otherwise, `StorageJournal.updateOne` asserts `matchedCount === 1`.

### 3. Journal / Ledger Atomicity — **PASS**
- **Location:** `server/src/services/storageJournalRetentionMigrationService.js` lines 327–363; `server/src/models/storageJournalMigrationLedger.js` lines 68–73.
- **Verification:** Both `StorageJournal.updateOne` (`vacuumAt: null`) and `StorageJournalMigrationLedger.updateOne` (`status: VERIFIED`, `upsert: true`) execute within the same `session.withTransaction` (`snapshot` / `w: 'majority'`). `storage_journal_migration_ledger` has a unique index on `{ migrationId: 1, journalId: 1 }` and intentionally has no TTL index.

### 4. CLI `parseArgs` Silent Flag Ignoring — **CLOSURE RECOMMENDED**
- **Location:** `scripts/migrateHistoricalStorageJournalRetention.js` lines 8–40.
- **Issue:** `parseArgs` has no `else` branch for unrecognized flags or flags missing their required argument (e.g., `--batch-size` without a value, or typos like `--allow-prod`). Unknown/malformed flags are silently ignored.
- **Required Closure:** Fail fast by throwing an explicit `Error` (and exiting non-zero) on any unrecognized argument or missing flag value.
