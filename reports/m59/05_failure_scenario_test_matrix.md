# M59 — Failure Scenario Test Matrix

All 12 tests in `migrationFramework.test.js` pass, including:
- Legacy lock-only without metadata fails closed (`LOCK_CONFLICT`).
- Lock-only with operation metadata (`migrationId`, `checksum`) recovers (`recoveryState: 'lock_only'`).
- Concurrent `runMigrations()` calls: only one executes, second fails with `LOCK_CONFLICT`, 1 document inserted.
- No-pending `runMigrations()` releases lock cleanly.
- `applied_stale_lock` recovery clears stale lock without rerunning migration.
- `interrupted_with_history` recovery preserves checkpoints.
