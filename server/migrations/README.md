# Paperless Database Migrations

## Overview
This directory holds forward-only, immutable ESM database migrations managed by `server/src/migrations/`.
**Note:** Normal application startup (`server/src/server.js`) does **not** execute migrations automatically in M51.

## Naming & Contract
Files must match `NNNNNN_description.mjs` (e.g. `000001_initial_example.mjs`) and export:
- `id`: Unique stable string identifier
- `version`: Positive integer matching the filename prefix
- `name`: Human-readable description
- `requiresTransaction`: Boolean (`true` requires a MongoDB replica set; never silently falls back to standalone)
- `up({ db, mongoose, session })`: Forward-only async migration function

## Integrity, Locking & Failure Semantics
- **SHA-256 Checksums:** Computed from exact file bytes; modified historical migrations fail closed with `MIGRATION_CHECKSUM_MISMATCH`.
- **History (`schema_migrations`):** Records `running`, `applied`, and `failed` states. Interrupted `running` or `failed` records block subsequent runs until manual operator inspection.
- **Singleton Lock (`schema_migration_locks`):** Atomically acquired and released only by the owning `ownerId`. Locks are never stolen based on age.
- **Forward-Only:** Automatic down-migrations are not supported; rollback of schema/data changes requires restoring a pre-upgrade backup via `restore.mjs`.

## Startup Schema Compatibility Gate (`SCHEMA_COMPATIBILITY_MODE`)
`server/src/server.js` runs a **read-only** compatibility check (`schemaCompatibilityGate.js`) after database connection and single-instance lease acquisition, before HTTP listening or background workers start:
- `legacy` (default): Allows startup with a structured warning if `schema_migrations` is absent (`LEGACY_UNMANAGED`), but still **blocks** on active locks, `running`/`failed` migrations, checksum mismatches, or unknown applied migrations.
- `enforce`: Blocks startup if `schema_migrations` is absent or any required migration is pending.
- **Startup/Migration Race:** The gate is read-only and does not hold a deployment-wide lock; operators must stop or isolate `server` instances before running `migrate.js migrate`.
```bash
node server/scripts/migrate.js status --db-name=<name>
node server/scripts/migrate.js plan --db-name=<name>
node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate
```
Requires `MIGRATION_MONGO_URI` (or `--db-uri=...`) and `--db-name=<name>`. Never defaults to production or staging.

## Baseline Index Migration (`000001_baseline_indexes.mjs`)
- `000001_baseline_indexes.mjs` (`requiresTransaction: false`) creates all 25 baseline correctness and performance indexes via `ensureCollectionIndex()`.
- **Why Non-Transactional:** MongoDB index DDL (`createIndex`) cannot run inside multi-document transactions.
- **Duplicate-Data Preflight & Conflict Detection:** Unique indexes check for duplicates before creation and fail closed without modifying data; conflicting same-name indexes fail closed without dropping/replacing.
- **`autoIndex` Unchanged:** `autoIndex` remains `true` by default in M54; `server.js` startup does not run migrations automatically.


## M55: Controlled `autoIndex: false` Transition (`INDEX_MANAGEMENT_MODE`)

Paperless supports an opt-in transition from implicit Mongoose index creation (`autoIndex: true`) to explicit migration-managed index creation via `INDEX_MANAGEMENT_MODE`:

- `INDEX_MANAGEMENT_MODE=legacy` (default): Preserves existing behavior (`autoIndex` uses Mongoose default `true`, and `SCHEMA_COMPATIBILITY_MODE` behaves as configured).
- `INDEX_MANAGEMENT_MODE=managed`:
  - Disables implicit Mongoose index creation at startup (`autoIndex: false` in `connectDB`).
  - Forces `SCHEMA_COMPATIBILITY_MODE=enforce` in the startup schema compatibility gate, regardless of `SCHEMA_COMPATIBILITY_MODE`.
  - Requires `000001_baseline_indexes` (and all discovered migrations) to be applied and checksum-valid in `schema_migrations` before the server starts.

> **Note:** `autoCreate` remains unchanged (Mongoose default) in M55.

### Fresh Installation Sequence (`managed` mode)
1. Provision MongoDB and set `MONGO_URI`.
2. Run explicit migrations before starting the app: `node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate` (applies `000001_baseline_indexes` and records `schema_migrations`).
3. Start the server with `INDEX_MANAGEMENT_MODE=managed`.

### Existing Installation Transition Sequence (`legacy` -> `managed`)
1. Run `node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate` against the existing database (inspects existing indexes, checks for duplicate data on unique indexes, and records `000001_baseline_indexes` in `schema_migrations`).
2. Switch configuration to `INDEX_MANAGEMENT_MODE=managed` and restart the server.
3. If `000001_baseline_indexes` has not been applied, startup fails closed with `MIGRATION_REQUIRED` instead of running with missing indexes.


## M57: Compatibility Metadata, `verify()` Hook & Resumable Checkpoints

### Compatibility Metadata
Migrations may declare:
- `phase`: `'baseline' | 'expand' | 'transition' | 'contract'` (defaults to `'baseline'`).
- `backwardCompatible`: `boolean` (defaults to `false`). `contract` migrations are forbidden from setting `backwardCompatible: true`.
- Persisted in `schema_migrations` and checked by `checkSchemaCompatibility`: an unknown applied migration is only permitted if `phase === 'expand' && backwardCompatible === true`.
- **Historical Binary Limitation**: Application binaries predating M57 do not understand `phase`/`backwardCompatible` and will still fail closed with `UNKNOWN_MIGRATION`.

### Optional `verify()` Postcondition Hook
- Migrations may export `async verify({ db, mongoose, session })`.
- Executed after `up()` succeeds and **before** `schema_migrations` is marked `applied`. Verification failure marks the migration `failed` and releases the lock. `status` and `plan` remain read-only.

### Resumable Nontransactional Checkpoints & Explicit `resume`
- Nontransactional migrations (`requiresTransaction: false`) may opt into `resumable: true`.
- `up({ db, mongoose, session: null, checkpoint })` receives `checkpoint.load()` and `checkpoint.save({ checkpointKey, cursor, processedCount })` backed by `migration_checkpoints` and bound to the migration's SHA-256 checksum.
- **At-least-once semantics**: A crash after batch writes but before `checkpoint.save()` replays that batch on resume; resumable migrations must be idempotent.
- **Explicit Resume CLI**: Normal `migrate` remains blocked on `running`/`failed` migrations. Resume explicitly with:
  ```bash
  node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate
  ```
- Application startup **never** executes or resumes migrations automatically.

### M57.1: Stale-Lock Recovery Protocol (`recover-lock`)
- **Why automatic lock expiry is absent**: A timestamp or TTL cannot prove that a remote migration process has stopped. Automatic lock stealing risks concurrent migrations.
- **After a process crash**: `schema_migration_locks` still holds `{ _id: 'singleton', ownerId }`, so normal `migrate` and `resume` fail closed with `LOCK_CONFLICT`.
- **Operator-controlled recovery sequence**:
  1. Verify all `server` and `migrate.js` processes are stopped/quiescent.
  2. Inspect `node server/scripts/migrate.js status --db-name=<name>` to identify the `running` migration ID and `ownerId`.
  3. Run atomic, ownership-checked stale-lock recovery (preserves checkpoints):
     ```bash
     node server/scripts/migrate.js recover-lock --db-name=<name> --id=<migrationId> --expected-owner=<ownerId> --confirm-quiescence --confirm-recover-lock
     ```
  4. Resume the interrupted migration:
     ```bash
     node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate
     ```
- Never manually delete `schema_migration_locks` outside this procedure.

### M59: Lock-First Execution & Orphan-Lock Recovery States
- **Lock-first execution (`runMigrations`)**: `runMigrations()` acquires the singleton `MigrationLock` *before* reading `SchemaMigration` and calling `evaluateState()`, eliminating the pre-lock TOCTOU race. `status` and `plan` remain lock-free and read-only.
- **`recover-lock` supported states**:
  - `interrupted_with_history` (`running`/`failed` history + matching lock `ownerId` and `checksum`): clears stale lock and preserves checkpoints for `resume`.
  - `lock_only` (no history record): requires unambiguous lock metadata (`migrationId` + `checksum`) matching the target migration; legacy locks missing metadata fail closed.
  - `applied_stale_lock` (`applied` history + stale lock): clears stale lock without rerunning the migration.
  - Any owner, migration ID, or checksum mismatch fails closed without deleting the lock.
