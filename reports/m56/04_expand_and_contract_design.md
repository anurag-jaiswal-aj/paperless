# M56 — Recommended Expand-and-Contract Design for Paperless

## Phase 1 — Expand
- **Preconditions**: Coordinated backup verified; `server` stopped (under current single-instance model) or all instances compatible with additive changes.
- **App Compatibility**: Currently deployed app must tolerate new optional/nullable fields (`strict: true` ignores them; `.lean()` reads must not assume they exist).
- **DB Compatibility**: Add new fields/collections as optional/nullable; add new indexes via explicit `indexMigrationHelper.js`. Never remove old fields or tighten constraints.
- **Migration Behavior**: Idempotent `up()`; verifies index creation or schema expansion postconditions.
- **Failure Handling & Rollback**: If expand fails, fix and re-run idempotent migration. Application rollback is safe if the compatibility gate permits backward-compatible expand migrations.

## Phase 2 — Transition (Dual-Write & Backfill)
- **Preconditions**: Expand migration applied and verified.
- **App Compatibility**: Deploy new app code that reads both old and new representations (handling `undefined` from `.lean()`) and dual-writes both formats where applicable.
- **DB Compatibility**: Both old and new formats coexist.
- **Migration Behavior**: Resumable, batched, idempotent backfill migration with checkpointing (`lastProcessedId` / batch cursor) and throttling.
- **Verification Criteria**: 0 remaining documents missing the new representation.
- **Failure Handling & Rollback**: On crash/failure, resume from last checkpoint. App rollback is safe *if* new app dual-wrote the old format, though documents created during rollback will need re-backfill.

## Phase 3 — Contract Readiness
- **Preconditions**: Transition backfill 100% complete and verified.
- **App & Worker Compatibility**: All `server` instances and background workers (`reconciliationScheduler`, `AppWorker`, `DeletionCleanupJob`, `StorageJournal`) are running new code; no queued/delayed jobs can write the old format.
- **Verification Criteria**: Observable compatibility checkpoint confirming 0 legacy-format writes and 0 active old-version leases. Require explicit operator confirmation before contraction.

## Phase 4 — Contract
- **Preconditions**: Phase 3 checkpoint passed and operator confirmation provided.
- **App Compatibility**: New app relies solely on the new representation.
- **DB Compatibility**: Remove old fields (`$unset`), drop deprecated indexes, or tighten `enum`/`required` constraints.
- **Failure Handling**: Partial failure requires forward-repair (re-running idempotent contraction) or DB restore.

## Phase 5 — Rollback and Recovery
- **Before Contraction**: Application-only rollback is safe (provided dual-write preserved old fields and the compatibility gate allows backward-compatible expand migrations).
- **After Contraction**: Application-only rollback is **unsafe** and will fail validation/queries. Full coordinated database + MinIO restore (`restore.mjs`) is required.
