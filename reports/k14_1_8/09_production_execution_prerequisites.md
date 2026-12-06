# Production Execution Prerequisites

1. Verify production database identity, collection name (`storage_operations`), and index (`idx_storage_journal_ttl_vacuum`).
2. Capture production document counts by `status` and count of `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` (including missing/malformed).
3. Confirm `TTLMonitor` status.
4. Confirm all application instances are upgraded to K.14.1.7+ before running migration.
5. Estimate duration and use bounded `_id` batches (500–1,000) with `w: 'majority'`.
6. Export `{ _id, operationId, vacuumAt }` pre-migration ledger if rollback is required.
7. Run post-migration validation (`countDocuments({ status: 'COMMITTED', vacuumAt: { $ne: null } }) === 0`).
