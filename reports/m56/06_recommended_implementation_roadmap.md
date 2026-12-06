# M56 — Recommended Implementation Roadmap

## Recommended Next Milestone: **M57 — Migration Phase Metadata, Postcondition Verification & Resumable Backfill Foundation**

### Goal
Close the two highest-priority framework gaps (**R-M56-01**, **R-M56-02**, **R-M56-04**) without prematurely introducing multi-instance orchestration.

### Scope
1. **Phase & Compatibility Metadata**: Allow migrations to declare `phase: 'expand' | 'transition' | 'contract'` and `backwardCompatible: boolean` (default `false`), allowing `schemaCompatibilityGate.js` to permit safe app rollbacks when only `backwardCompatible: true` expand migrations are ahead of the app.
2. **Postcondition Verification (`verify()`)**: Support an optional `verify({ db, mongoose, session })` hook in `migrationRunner.js` that must pass before marking a migration `applied`.
3. **Resumable Batch Checkpointing**: Add a `checkpoint` collection/helper (`migration_checkpoints`) for nontransactional data migrations so interrupted backfills can resume from `lastProcessedId` instead of restarting from scratch.

### Dependencies
- M51–M55.1 migration framework and compatibility gate.

### Expected Code Areas
- `server/src/migrations/migrationRegistry.js`
- `server/src/migrations/migrationRunner.js`
- `server/src/migrations/schemaCompatibilityGate.js`
- `server/src/migrations/migrationFramework.test.js`, `schemaCompatibilityGate.test.js`

### Tests Required
- Unit/integration tests (`MongoMemoryReplSet`) for `verify()` pass/fail, `backwardCompatible` expand rollback in `schemaCompatibilityGate`, and simulated crash/resume of a batched backfill.

### Safety Boundaries & Live-Test Note
- Local `MongoMemoryReplSet` only; no live DB or Docker changes.
- Live rolling-deployment and production-scale backfill performance would still require a separately authorized staging validation milestone.
