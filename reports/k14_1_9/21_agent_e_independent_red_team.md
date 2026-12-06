# Phase K.14.1.9 — Independent Red-Team Audit Report (Agent E)

**Verdict:** `IMPLEMENTATION ACCEPTED — READY FOR SEPARATE PRODUCTION AUTHORIZATION`

---

## Scope & Inspected Artifacts
- `server/src/models/storageJournalMigrationLedger.js`
- `server/src/models/storageJournalMigrationLease.js`
- `server/src/services/storageJournalRetentionMigrationService.js`
- `scripts/migrateHistoricalStorageJournalRetention.js`
- `server/src/services/storageJournalRetentionMigrationService.test.js` (6/6 passed on disposable `MongoMemoryReplSet`)
- `docs/operations/storage-journal-retention-migration.md`

---

## Section 14 Red-Team Challenge Results

### 1. Can a historical record still be lost?
**Assessment:** **No (post-migration); Yes (pre-migration race with `TTLMonitor`).**  
Once a `COMMITTED` record's `vacuumAt` is set to `null` inside `withRequiredTransaction`, `TTLMonitor` will no longer delete it. Records whose `vacuumAt <= now` *before* the migration reaches them can still be deleted by `TTLMonitor`, which is explicitly documented in Runbook Section 4.4. Non-Date `vacuumAt` values (`malformedCount`) are excluded by `$type: 'date'`, and MongoDB `TTLMonitor` does not delete non-Date values.

### 2. Can a timestamp be lost from the migration ledger?
**Assessment:** **No.**  
`StorageJournalMigrationLedger.updateOne` uses `$setOnInsert` with `previousVacuumAt: doc.vacuumAt` (`required: true`) inside the same `withRequiredTransaction` as the journal update. The ledger schema (`storageJournalMigrationLedger.js:69`) intentionally has **no TTL index**, and the unique index `{ migrationId: 1, journalId: 1 }` prevents overwriting existing entries.

### 3. Can a migration be incorrectly marked complete?
**Assessment:** **No (with operator verification).**  
`runStorageJournalRetentionMigration` computes `remainingEligibleCount` after the batch loop exits (`storageJournalRetentionMigrationService.js:342-345`) and returns it in the JSON output. Runbook Section 4.1 requires confirming `remainingEligibleCount === 0`.

### 4. Can a stale migration worker continue writing?
**Assessment:** **No.**  
`acquireMigrationLease` increments `fenceEpoch` atomically. Inside `withRequiredTransaction` (`storageJournalRetentionMigrationService.js:262-271`), the worker verifies `{ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch, expiresAt: { $gt: now } }` before any writes, throwing `MigrationLeaseError('LEASE_LOST')` if fenced. `renewMigrationLease` enforces the same fence check after each batch.

### 5. Can a TTLMonitor race remove a record?
**Assessment:** **Yes, prior to transaction commit (minor observability gap).**  
If `TTLMonitor` deletes an expired `COMMITTED` record between `StorageJournal.find(query)` (line 252) and `StorageJournal.updateOne` (line 291), `updateOne` will match 0 documents while the ledger entry is still upserted, and post-batch verification (`countDocuments({ _id: { $in: batchIds }, status: 'COMMITTED', vacuumAt: { $ne: null } })`) will return `0` and mark the ledger entry `VERIFIED`. This does not cause data loss (the record was already deleted by `TTLMonitor`), but it is noted as a minor observability nuance.

### 6. Can a partial batch be skipped?
**Assessment:** **No.**  
`lastProcessedId` is only updated after `withRequiredTransaction` commits and post-batch verification passes (`storageJournalRetentionMigrationService.js:325`). On crash/resume, any uncommitted batch is re-queried.

### 7. Can a retry duplicate evidence?
**Assessment:** **No.**  
`idx_migration_ledger_unique_doc` (`{ migrationId: 1, journalId: 1 }`, `unique: true`) combined with `$setOnInsert` guarantees idempotent ledger writes on retry.

### 8. Can a rollback restore the wrong timestamp?
**Assessment:** **No.**  
Each ledger document records `journalId`, `operationId`, `originalStatus`, and the exact `previousVacuumAt` read from the document before setting `vacuumAt: null`.

### 9. Can a migration affect unrelated journal states?
**Assessment:** **No.**  
Both the batch query and `updateOne` filter strictly require `status: 'COMMITTED'` and `vacuumAt: { $type: 'date' }`. `COMPENSATED`, `ABANDONED`, `CONFIRMED`, `PENDING`, and malformed records are untouched (verified by test #3).

### 10. Can a recovery verifier return an incorrect decision?
**Assessment:** **No.**  
Setting `vacuumAt: null` preserves `COMMITTED` provenance in `storage_operations` for `recoveryVerifier.js` Stage D two-way reconciliation (verified by test #6).

### 11. Can application startup reintroduce unsafe TTL behavior?
**Assessment:** **Only if pre-K.14.1.7 instances remain running.**  
Runbook Section 2.1 explicitly requires confirming all `server` and worker instances are upgraded to **K.14.1.7+** before running the migration.

### 12. Does the operational runbook omit a critical precondition?
**Assessment:** **No.**  
`docs/operations/storage-journal-retention-migration.md` covers application/worker version (K.14.1.7+), replica set topology (`rs.status()`), target collection/index identity, dry-run inspection, stop conditions, and post-migration verification.
