# M62.1 — Migration Design and Execution

- **Migration:** `server/migrations/000002_workspace_foundation.mjs` (`version: 2`, `phase: 'expand'`, `backwardCompatible: true`, `resumable: true`).
- **Idempotency:** Uses `ensureCollectionIndex` for all 7 indexes and `updateOne(..., { $setOnInsert: ... }, { upsert: true })` for personal workspaces/memberships, plus `updateMany` for `workspaceId` backfill.
- **Staging/Production:** **Not executed** against any persistent environment.
