# Phase K.14.1.9.2 — Independent Red-Team Review (Agent E)

**Verdict:** `K.14.1.9.2 ACCEPTED — READY FOR SEPARATE OPERATIONAL REVIEW`

**Scope:** Strictly read-only audit of:
- `server/src/services/storageJournalRetentionMigrationService.js`
- `server/src/services/storageJournalRetentionMigrationService.test.js`
- `server/src/models/storageJournalMigrationLedger.js`
- `server/src/models/storageJournalMigrationLease.js`
- `scripts/migrateHistoricalStorageJournalRetention.js`
- `docs/operations/storage-journal-retention-migration.md`

**Independent Test Execution:**
- `npx vitest run server/src/services/storageJournalRetentionMigrationService.test.js` -> **9/9 passed** on `MongoMemoryReplSet` (3555ms).

---

## Section 13 Red-Team Challenge Results

1. **False `VERIFIED` after TTL deletion (F-01): PASS**
   - Inside `runLeaseFencedTransaction`, each discovered `doc` is re-read via `StorageJournal.findOne({ _id: doc._id, status: STORAGE_JOURNAL_STATUS.COMMITTED, vacuumAt: { $type: 'date' } }).session(session)`.
   - Missing or modified documents are recorded in `StorageJournalMigrationLedger` as `REQUIRES_RECONCILIATION` (`lastError: 'JOURNAL_MISSING_OR_CHANGED_BEFORE_TX'`) and skipped.
   - `StorageJournal.updateOne` asserts `updateRes.matchedCount === 1`, throwing `MigrationSafeguardError('UNEXPECTED_MATCHED_COUNT')` otherwise.
   - Verified by test: `handles TTLMonitor deletion between discovery and transaction without marking VERIFIED (F-01)`.

2. **Standalone CLI fencing failure (F-02): PASS**
   - `runLeaseFencedTransaction` uses `mongoose.startSession()` and `session.withTransaction` with `readPreference: 'primary'`, `readConcern: { level: 'snapshot' }`, and `writeConcern: { w: 'majority' }`.
   - It fences against `StorageJournalMigrationLease` (`ownerId` + `fenceEpoch` + `expiresAt > now`) inside the transaction without bypassing `dbTransaction.js` for application callers.

3. **Journal update with incomplete ledger (F-03): PASS**
   - `StorageJournal.updateOne({ ... }, { $set: { vacuumAt: null } }, { session })` and `StorageJournalMigrationLedger.updateOne({ ... }, { $set: { status: MIGRATION_LEDGER_STATUS.VERIFIED, ... } }, { upsert: true, session })` execute atomically inside the same `runLeaseFencedTransaction`.

4. **Ambiguous transaction commit: PASS**
   - `session.withTransaction` handles transient transaction and unknown commit result retries.
   - Both the `StorageJournal` filter (`vacuumAt: { $type: 'date' }`) and `StorageJournalMigrationLedger` upsert (`{ migrationId, journalId }`) are idempotent across retries or restarts.

5. **Stale owner writes after takeover (F-04): PASS**
   - `runLeaseFencedTransaction` validates `StorageJournalMigrationLease.findOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }).session(session)` before any writes, throwing `MigrationLeaseError('LEASE_LOST')` if stolen.
   - Verified by test: `allows expired lease takeover with incremented fenceEpoch and fences stale owner inside transaction (F-04)`.

6. **Concurrent migration lease acquisition (F-04): PASS**
   - `acquireMigrationLease` uses `findOneAndUpdate` with `fenceEpoch: existing.fenceEpoch` optimistic concurrency (or `upsert: !existing` on unique `_id: MIGRATION_LEASE_ID`).
   - Verified by test: `enforces single winner under Promise.all concurrent lease acquisition (F-04)`.

7. **Restart during migration: PASS**
   - `StorageJournalMigrationLedger` has unique index `idx_migration_ledger_unique_doc` on `{ migrationId: 1, journalId: 1 }` with no TTL index.
   - Verified by test: `resumes cleanly after mid-flight crash without duplicating ledger entries`.

8. **Old application record creation: PASS**
   - `docs/operations/storage-journal-retention-migration.md` Section 2 Preflight Checklist explicitly requires confirming all `server` and worker instances are upgraded to `K.14.1.7+` before running `--apply`.

9. **Accidental production authorization: PASS**
   - `APPLY` mode requires `options.apply === true && options.mode === 'APPLY'`, exact `databaseName === actualDbName`, non-empty `migrationId`, `targetCollection === 'storage_operations'`, and `allowProduction === true` whenever `NODE_ENV === 'production'` or `/prod/i.test(actualDbName)`.

10. **Dry-run writes: PASS**
    - Default mode is `DRY_RUN`, which only executes read-only `listCollections`, `indexes()`, `aggregate()`, and `countDocuments()`.
    - Verified by test: `runs in DRY_RUN mode by default with zero database writes`.

11. **Recovery verifier false-positive: PASS**
    - Verified by test: `preserves recoveryVerifier.js Stage D provenance after migration`, which runs `verifyRecoverySet(..., { enforceTwoWayReconciliation: true })` on a migrated `COMMITTED` record (`vacuumAt: null`) and confirms zero `UNJOURNALED_OBJECT_DETECTED` or `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` diagnostics.
