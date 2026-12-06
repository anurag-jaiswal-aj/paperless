# Production Prerequisites

1. Verify production `storage_operations` counts by `status` and count of `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }`.
2. Verify `idx_storage_journal_ttl_vacuum` and `TTLMonitor` status.
3. Confirm all app instances are on K.14.1.7+.
4. Export pre-migration ledger if rollback is required.
