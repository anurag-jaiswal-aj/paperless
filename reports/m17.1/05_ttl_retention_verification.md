# 05 — TTL Retention Verification

- `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }, { expireAfterSeconds: 0 }`) only expires documents with a `Date` `vacuumAt <= now`; `vacuumAt: null` is immune.
- `reconcileDelete` sets `vacuumAt = now + 7 days` on both 404 and post-delete `CONFIRMED` transitions.
- `PUT_OBJECT`/`COPY_OBJECT`/`MULTIPART_UPLOAD` `confirmOperation` without `vacuumAt` leaves `vacuumAt: null`.
- `PENDING`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`, and `DEAD_LETTER` retain `vacuumAt: null`.
