# 03 — TTL and Lifecycle Verification

- `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }, { expireAfterSeconds: 0 }`) only expires `Date` `vacuumAt <= now`.
- `reconcileDelete` sets 7-day `vacuumAt` on both 404 and post-delete `CONFIRMED` transitions.
- `PENDING`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`, `DEAD_LETTER`, and `PUT_OBJECT` `confirmOperation` retain `vacuumAt: null`.
