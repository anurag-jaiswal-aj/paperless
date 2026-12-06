# M56 — Migration Framework & Execution Semantics Audit

## Files Inspected
- `server/src/migrations/migrationRegistry.js` (lines 7–94)
- `server/src/migrations/migrationRunner.js` (lines 24–184)
- `server/src/migrations/migrationHistoryRepository.js` (lines 3–24)
- `server/src/migrations/migrationLockRepository.js` (lines 24–58)
- `server/src/migrations/migrationChecksum.js` (lines 7–10)
- `server/src/migrations/migrationErrors.js` (lines 1–14)
- `server/src/migrations/indexMigrationHelper.js` (lines 62–91)
- `server/scripts/migrate.js` (lines 76–91)

## Assessment Findings

1. **Deterministic ordering & immutable identity**: **Yes.** `discoverMigrations` (`migrationRegistry.js:12-94`) enforces `NNNNNN_description.mjs`, sorts lexicographically (`L23-26`), validates `def.version === Number(match[1])` (`L71-77`), rejects duplicate `id`/`version` (`L64-69`), and sorts by `a.version - b.version` (`L93`). `SchemaMigration` enforces `unique: true` on `id` and `version` (`migrationHistoryRepository.js:5-6`).
2. **Checksum enforcement**: **Yes.** `computeFileChecksum` (`migrationChecksum.js:7-10`) hashes exact file bytes with SHA-256. `evaluateState` (`migrationRunner.js:40-50`) and `schemaCompatibilityGate.js` block on `CHECKSUM_MISMATCH`.
3. **Failed & interrupted migration detection**: `runMigrations` writes `status: 'running'` before `up()` (`migrationRunner.js:116-124`) and updates to `status: 'failed'` on caught error (`L159-162`). A process crash leaves `status: 'running'` (and the singleton lock held). `evaluateState` (`L24-32`) blocks all `planMigrations` and `runMigrations` with `RUNNING_OR_INTERRUPTED` (`L91-97`).
4. **Nontransactional partial application**: When `requiresTransaction: false`, `m.up({ db: connection.db, mongoose, session: null })` runs outside a transaction (`migrationRunner.js:142-144`). Partial writes persist on failure/crash, while `schema_migrations` only records `failed` or `running` with no partial-progress representation.
5. **Retry & roll-forward safety**: **Not automatic.** Any `running`/`failed` record blocks `runMigrations`. Retrying requires manual cleanup of `schema_migrations` and `schema_migration_locks`, and is only safe if `up()` is idempotent (e.g., `ensureCollectionIndex`).
6. **Postcondition verification**: **No.** `migrationRegistry.js:56` only requires `up()`; there is no `verify()` or `postcheck()` hook in `runMigrations` (`migrationRunner.js:132-157`).
7. **Application vs. database rollback distinction**: **No.** Forward-only framework with no `down()` support (`migrationRegistry.js:46-62`).
8. **Lock acquisition & release**: Fail-closed singleton insert (`migrationLockRepository.js:24-45`) with owner-matched release in `finally` (`L50-58`, `migrationRunner.js:175-184`). Crash leaves lock held until manual intervention.
9. **Operator visibility**: `migrate.js` (`L76-91`) provides `status`, `plan`, and `migrate` JSON output with distinct exit codes. `SchemaMigration` records `status`, `startedAt`, `completedAt`, `executionDurationMs`, `ownerId`, and `error` (`err?.message`), but does not persist stack traces or in-flight batch progress.

## Direct Answers to Technical Questions (1–4)
1. **Resumable data migrations vs. migration-level retry**: Only migration-level execution (with manual cleanup before retry); no resumable data migration support.
2. **Partial progress in migration history**: **No.** `SchemaMigration` only tracks `'running' | 'applied' | 'failed'`.
3. **Safe resume after crash for nontransactional migration**: **No**, not via the framework.
4. **Standard checkpoint or batch-progress interface**: **No.** `m.up` only receives `{ db, mongoose, session }`.
