# M57.2 — Checkpoint & Batch Replay Safety

- **At-least-once semantics**: Resumable migrations run non-transactionally (`requiresTransaction: false`). If batch writes succeed and `checkpoint.save()` fails (or process crashes), `resumeMigration` replays from the last persisted cursor. Idempotency is an explicit migration-author contract.
- **Checkpoint hardening (`migrationCheckpointRepository.js:45-83`)**:
  - Rejects `cursor === undefined` and non-finite numeric cursors (`EXECUTION_FAILED`).
  - Requires active `MigrationLock` ownership (`lock.ownerId === ownerId`, else `LOCK_CONFLICT`).
  - Enforces `existing.checksum === checksum` (`CHECKSUM_MISMATCH`).
  - Rejects regressing `processedCount` and regressing numeric `cursor` (`EXECUTION_FAILED`).
