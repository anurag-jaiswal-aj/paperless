# Agent E — Independent Whole-Milestone Red Team Audit (Phase K.14.1.9.1)

**Verdict:** `K.14.1.9 REJECTED — MIGRATION SAFETY NOT ESTABLISHED`

---

## 1. Executive Summary

An independent, strictly read-only red-team audit of the K.14.1.9 Historical `StorageJournal` Retention Migration (`F-04`) was conducted across:
- `server/src/models/storageJournalMigrationLedger.js`
- `server/src/models/storageJournalMigrationLease.js`
- `server/src/services/storageJournalRetentionMigrationService.js`
- `scripts/migrateHistoricalStorageJournalRetention.js`
- `server/src/utils/dbTransaction.js`
- `server/src/services/instanceLeaseService.js`
- `docs/operations/storage-journal-retention-migration.md`

While the migration design incorporates strong structural safeguards (dry-run default, replica-set requirement, database/collection/index verification, fenced migration lease, and permanent ledger without TTL), **two critical implementation defects** prevent safe production or staging execution:

1. **Production/Staging CLI Dead-on-Arrival (`InstanceFencedError`):** `scripts/migrateHistoricalStorageJournalRetention.js` does not acquire an `InstanceLease`. In `NODE_ENV=production` or `NODE_ENV=staging` (outside Vitest/Jest), `withRequiredTransaction` in `server/src/utils/dbTransaction.js` invokes `assertInstanceLeader` and `verifyTransactionalFence` in `server/src/services/instanceLeaseService.js`, which unconditionally throw `InstanceFencedError` (`503 INSTANCE_FENCED`) when `activeInstanceId` is `null`. The CLI cannot complete a single batch in production or staging.
2. **Silent `TTLMonitor` Race & False `VERIFIED` Ledger State:** If MongoDB's `TTLMonitor` deletes an expired `COMMITTED` document between batch discovery (`StorageJournal.find`, line 252) and the transactional update (`StorageJournal.updateOne`, line 291), `matchedCount: 0` is silently ignored. The post-batch `countDocuments` check (line 307) sees `0` unverified documents, and `StorageJournalMigrationLedger.updateMany` (line 320) falsely marks the deleted record's ledger entry as `VERIFIED`.

---

## 2. Detailed Challenge of All 15 Failure Cases

| # | Failure Case | Audit Result | Evidence & Analysis |
|---|---|---|---|
| 1 | **Dry-Run Write Leakage** | **PASS** | `runStorageJournalRetentionMigration` in `DRY_RUN` mode (lines 164–206) executes only `aggregate`, `countDocuments`, and `listCollections`. No writes or collection creations occur. |
| 2 | **Target Database / Collection / Index Mismatch** | **PASS** | `verifyTargetCollectionAndIndex` (lines 45–65) verifies `storage_operations` exists and `idx_storage_journal_ttl_vacuum` has `{ vacuumAt: 1 }` and `expireAfterSeconds: 0`. `APPLY` mode enforces `options.databaseName === actualDbName`, `options.migrationId`, `options.targetCollection === TARGET_COLLECTION`, and `allowProduction` for `NODE_ENV === 'production'` or `/prod/i.test(actualDbName)`. |
| 3 | **Standalone CLI in `production`/`staging` (`InstanceFencedError`)** | **FAIL (CRITICAL)** | `scripts/migrateHistoricalStorageJournalRetention.js` connects via `mongoose.connect(mongoUri)` without initializing an `InstanceLease`. `withRequiredTransaction` (`dbTransaction.js` lines 239–258, 344–379) calls `assertInstanceLeader` and `verifyTransactionalFence` (`instanceLeaseService.js` lines 96–100, 156–161), which throw `InstanceFencedError` whenever `activeInstanceId` is `null` in `production` or `staging` (bypassed only when `VITEST` or `JEST_WORKER_ID` is set). |
| 4 | **`TTLMonitor` Deletes Record Between Discovery and Transaction** | **FAIL (CRITICAL)** | `StorageJournal.updateOne` (`storageJournalRetentionMigrationService.js` lines 291–299) ignores `matchedCount`. If `TTLMonitor` deletes the document before the transaction, `StorageJournalMigrationLedger.updateOne` still upserts `LEDGER_RECORDED`, post-batch `countDocuments` (lines 307–311) returns `0`, and `updateMany` (lines 320–323) falsely marks the ledger entry `VERIFIED`. |
| 5 | **Crash Between Transaction Commit and Ledger `VERIFIED` Update** | **PARTIAL / GAP** | `StorageJournalMigrationLedger.updateMany` (lines 320–323) runs *outside* `withRequiredTransaction`. If the process crashes after commit but before `updateMany`, `StorageJournal` has `vacuumAt: null` while the ledger remains `LEDGER_RECORDED`. Subsequent runs query `vacuumAt: { $type: 'date' }` and skip these records, leaving ledger entries permanently stuck at `LEDGER_RECORDED`. |
| 6 | **Concurrent Migration Execution** | **PASS** | `acquireMigrationLease` (lines 67–108) and `renewMigrationLease` (lines 110–141) use `ownerId`, `fenceEpoch`, and `expiresAt` with atomic `findOneAndUpdate`, plus an in-transaction lease check (lines 262–271). |
| 7 | **Standalone MongoDB (Non-Replica Set)** | **PASS** | `withRequiredTransaction` calls `assertTransactionsSupported()`, throwing `ReplicaSetRequiredError` on standalone topology. |
| 8 | **Batch Size Bounds & Invalid CLI Args** | **PASS** | `validateBatchSize` (lines 35–43) enforces integer `1..1000` (default `500`), rejecting `NaN` or out-of-range values with `RangeError`. |
| 9 | **Malformed `vacuumAt` Values** | **PASS** | `DRY_RUN` reports `malformedCount` (`vacuumAt: { $ne: null, $not: { $type: 'date' } }`). `APPLY` filters strictly on `vacuumAt: { $type: 'date' }`. |
| 10 | **Non-`COMMITTED` Journal Records** | **PASS** | Both `DRY_RUN` and `APPLY` filter on `status: STORAGE_JOURNAL_STATUS.COMMITTED`, leaving `PENDING`, `COMPENSATED`, `ABANDONED`, and `CONFIRMED` untouched. |
| 11 | **Duplicate Ledger Entries on Retry** | **PASS** | `storageJournalMigrationLedgerSchema` defines a unique index `{ migrationId: 1, journalId: 1 }` (`idx_migration_ledger_unique_doc`), and `updateOne` uses `$setOnInsert` with `upsert: true`. |
| 12 | **Ledger Accidental TTL Deletion** | **PASS** | `storageJournalMigrationLedger.js` intentionally defines no TTL index, preserving `previousVacuumAt` permanently. |
| 13 | **Transaction Timeout / Lease Expiry** | **PASS** | `withRequiredTransaction` sets `timeoutMS: 10000` and `maxCommitTimeMS: 10000`, while `DEFAULT_LEASE_TTL_MS` is `60000` and is renewed after each batch. |
| 14 | **Production Guardrail Bypass** | **PASS** | `APPLY` mode rejects `NODE_ENV === 'production'` or `/prod/i.test(actualDbName)` unless `allowProduction: true` (`--allow-production`) is explicitly passed. |
| 15 | **Runbook Accuracy** | **FAIL (BLOCKED BY #3)** | `docs/operations/storage-journal-retention-migration.md` instructs operators to run `node scripts/migrateHistoricalStorageJournalRetention.js --apply ...` in production, which will fail immediately with `InstanceFencedError`. |

---

## 3. Required Remediations Before Re-Audit

1. **Resolve CLI `InstanceFencedError` in `production`/`staging`:** Either provide a sanctioned, non-instance-fenced transaction path for offline CLI migrations (or explicitly support an authorized migration execution context) so `withRequiredTransaction` does not fail on `activeInstanceId === null` in `production`/`staging`.
2. **Handle `TTLMonitor` Races Explicitly:** Inspect `matchedCount` on `StorageJournal.updateOne` inside `withRequiredTransaction`. If `matchedCount === 0`, record the ledger entry as `REQUIRES_RECONCILIATION` (or `FAILED` with `lastError: 'Document deleted by TTLMonitor prior to migration'`) rather than marking it `VERIFIED`.
3. **Move `VERIFIED` Status Update Inside Transaction (or Reconcile):** Update the ledger status to `VERIFIED` atomically or reconcile `LEDGER_RECORDED` entries on resume.
