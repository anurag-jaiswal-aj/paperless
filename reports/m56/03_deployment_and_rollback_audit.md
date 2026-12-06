# M56 — Deployment, Startup, and Rollback Audit

## Files Inspected
- `server/src/server.js` (lines 908–1134)
- `server/src/migrations/schemaCompatibilityGate.js` (lines 67–201)
- `server/migrations/README.md` (lines 19, 25)
- `docs/operations/self-hosting-runbook.md` (lines 104–272)
- `docker-compose.yml` (lines 91–97)

## Assessment Findings

1. **Rolling deployments & multi-version coexistence**: **Not supported.**
   - `server/src/server.js:973-1000` enforces `acquireInstanceLease()` before the compatibility gate, exiting on a second instance (`startup.single_instance_violation`).
   - `docker-compose.yml:91-97` hardcodes `container_name: paperless-server` and `replicas: 1`.
   - `schemaCompatibilityGate.js:155-162` throws `UNKNOWN_MIGRATION` if `schema_migrations` contains any `applied` migration absent from the starting app's `migrationsDir`, and `173-192` throws `MIGRATION_REQUIRED` if any local migration is unapplied.
2. **Rollback blocking**: **Yes.** `UNKNOWN_MIGRATION` blocks an older code version from starting if a newer version's migration is in `schema_migrations`, even if the migration was purely additive/backward-compatible.
3. **Contraction protection**: `schemaCompatibilityGate.js` only runs at startup (`server.js:1002-1032`); it does not fence an already-running old instance if a contraction migration is executed while it is live. Operators must stop `server` before `migrate.js migrate` (`server/migrations/README.md:25`).
4. **Background workers & queued jobs**: **Not included** in `schemaCompatibilityGate.js` (`reconciliationScheduler` at `server.js:1108-1134`, `workerCoordinationService`, and `setImmediate` email jobs are not checked).
5. **Expand/contract pause & verification**: **No** pause or verification checkpoint between expand and contract exists in `docs/operations/self-hosting-runbook.md:217-226`.
6. **Rollback vs. DB recovery**: `docs/operations/self-hosting-runbook.md:230-237` distinguishes code-only rollback from coordinated `restore.mjs` (MongoDB + MinIO). Live production DR and zero-downtime upgrade/rollback remain unvalidated (`L133-135`).
7. **Running migrations with live traffic**: **Unsafe** (`server/migrations/README.md:25` requires stopping/isolating `server`).

## Direct Answers to Technical Questions (5–10)
5. **App versions in compatibility gate**: Not represented; the gate only compares `schema_migrations` against local `migrationsDir` files.
6. **Distinguishing new-app-only vs. dual-version-safe migrations**: **No.**
7. **Preventing contract migrations while old instances are active**: Only via single-instance lease + manual operator stop; no migration-level fencing of live instances.
8. **Background workers writing old formats**: **Yes**, if workers/jobs run with old code or in-memory state.
9. **Reliable compatibility verification window**: **No** (single-step upgrade in runbook).
10. **Required framework capabilities**: Phase metadata (`expand`/`contract`), compatibility range declarations, resumable batch checkpointing, postcondition `verify()`, and contract-readiness gating.
