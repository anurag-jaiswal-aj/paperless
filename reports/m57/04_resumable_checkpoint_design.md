# M57 — Resumable Checkpoint Design

- **Repository**: `server/src/migrations/migrationCheckpointRepository.js` (`migration_checkpoints` collection, unique `migrationId`).
- **Checksum Binding**: `loadCheckpoint({ migrationId, checksum })` throws `CHECKSUM_MISMATCH` if `doc.checksum !== checksum`.
- **Opt-In & Safety**: Only `requiresTransaction: false` migrations may set `resumable: true`. Transactional migrations are rejected at registration (`INVALID_DEFINITION`).
- **At-Least-Once Semantics**: `up({ db, mongoose, session: null, checkpoint })` calls `checkpoint.load()` and `checkpoint.save({ checkpointKey, cursor, processedCount })` after each idempotent batch.
- **Explicit Resume**: Normal `migrate` remains blocked on `running`/`failed`. Operators resume explicitly via `node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate`.
