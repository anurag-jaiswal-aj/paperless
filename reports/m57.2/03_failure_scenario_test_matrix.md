# M57.2 — Failure Scenario Test Matrix

All 20 failure scenarios are covered across `migrationFramework.test.js` (11 tests) and `schemaCompatibilityGate.test.js` (6 tests):
- Crash leaves `running` history + stale lock; ordinary `resume` fails with `LOCK_CONFLICT`.
- `recover-lock` requires `--confirm-quiescence` and `--confirm-recover-lock`, rejects wrong `expectedOwnerId`, preserves checkpoint, and rejects concurrent recovery.
- `resume` after recovery acquires a new `ownerId`, continues from preserved checkpoint, releases only its own lock on success/failure, and blocks a second `resume`.
- Batch write success + checkpoint save failure replays idempotently without duplicating data.
- Stale owner, invalid cursor (`undefined`/`NaN`), regressing `cursor`/`processedCount`, and `CHECKSUM_MISMATCH` all fail closed.
- `verify()`-before-`applied`, transactional `resumable: true` rejection, and compatibility metadata (`expand` vs `contract`) remain intact.
