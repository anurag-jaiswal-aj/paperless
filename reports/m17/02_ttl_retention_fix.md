# 02 — TTL Retention Fix

- `StorageReconciliationService.reconcileDelete` now passes `vacuumAt: new Date(now.getTime() + RECONCILIATION_RETRY_POLICY.DELETE_VACUUM_RETENTION_MS)` (7 days) to `StorageJournal.confirmOperation` at both confirmation sites (head 404 and post-delete).
- Unresolved states (`PENDING`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`) and `DEAD_LETTER` records retain `vacuumAt: null` and are never expired by TTL.
