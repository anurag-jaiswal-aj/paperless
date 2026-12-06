# M60.7.0 — Proposed Gate 5 Execution Plan

- **Proposed command**:
  ```sh
  docker compose --env-file .env.staging exec -T server node scripts/migrate.js apply --target-db paperless_staging --confirm-migrate=YES
  ```
- **Pending migration**: `000001_baseline_indexes`
- **Locking**: `migrationRunner.js` acquires/releases `schema_migration_locks` singleton lock.
- **Post-migration verification**: `schema_migrations` has `000001_baseline_indexes` (`status: applied`), `schema_migration_locks` is empty, `paperless_staging` counts remain `1/1/3/1`, and `/api/health/ready` returns `HTTP 200`.
- **Recovery**: Restore from Gate 4 backup `backup-2026-12-05T10-25-07-671Z-bf9aaf3e` if migration fails.
