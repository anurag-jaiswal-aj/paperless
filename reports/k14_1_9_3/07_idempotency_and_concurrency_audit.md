# Idempotency and Concurrency Audit

- Re-running `APPLY` with same or different `migrationId` skips already-migrated (`vacuumAt: null`) records.
- `Promise.all` concurrent lease acquisition allows only 1 winner (`MigrationLeaseError` for loser).
