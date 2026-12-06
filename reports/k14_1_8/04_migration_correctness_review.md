# Migration Correctness Review

- **Collection:** `storage_operations` (Verified).
- **Predicate:** `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` captures `Date`, missing, and malformed `vacuumAt` values on `COMMITTED` records only.
- **Idempotency:** Strictly idempotent (re-run matches 0 documents).
- **Batching:** Bounded `_id` batching (500–1,000 per batch) is recommended over unbounded `updateMany` to avoid oplog spikes and WiredTiger contention.
