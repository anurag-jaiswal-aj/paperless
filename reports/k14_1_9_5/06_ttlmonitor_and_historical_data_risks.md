# 06 — TTLMonitor and Historical Data Risks

**Phase:** K.14.1.9.5

---

## 1. TTLMonitor Interaction

- `TTLMonitor` runs approximately every 60 seconds on the MongoDB primary.
- Any `COMMITTED` record in `storage_operations` with `vacuumAt <= now` (`expiredEligibleCount`) is actively eligible for deletion by `TTLMonitor` until `vacuumAt` is set to `null`.
- The migration prioritizes expired records first (`sort({ vacuumAt: 1, _id: 1 })`).

## 2. Race Handling

- If `TTLMonitor` deletes a record between the batch `find()` and `runLeaseFencedTransaction`, the in-transaction `StorageJournal.findOne` returns `null`.
- The service upserts `REQUIRES_RECONCILIATION` (`lastError: 'JOURNAL_MISSING_OR_CHANGED_BEFORE_TX'`) in `storage_journal_migration_ledger` and continues.
- **Irreversibility:** Records already deleted by `TTLMonitor` cannot be restored by this migration; hence a verified pre-migration backup/snapshot is mandatory before `--apply`.
