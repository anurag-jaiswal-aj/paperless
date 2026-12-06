# M57.1 — Checkpoint Integrity Audit (Agent B)

## Findings
- `saveCheckpoint` previously did not verify `MigrationLock` ownership or monotonic `processedCount`.
- M57.1 hardens `saveCheckpoint` in `server/src/migrations/migrationCheckpointRepository.js`:
  - Requires `MigrationLock` (`_id: 'singleton'`) to be held by `ownerId` (`LOCK_CONFLICT`).
  - Enforces `existing.checksum === checksum` (`CHECKSUM_MISMATCH`).
  - Enforces monotonic `processedCount` (`processedCount < existing.processedCount` throws `EXECUTION_FAILED`).
- At-least-once batch replay semantics remain explicit; idempotency is the responsibility of each migration's `up()`.
