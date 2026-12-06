# M60.0 — 9-Gate Staging Execution Plan

Each gate requires **separate explicit operator authorization**:
1. **Gate 1 — Staging environment verification**: Inspect `.env`, Compose config, and target `<db_name>` / `<bucket>` (read-only).
2. **Gate 2 — Staging service startup**: `docker compose up -d` and verify `/api/health/ready` returns `200`.
3. **Gate 3 — Synthetic source-data preparation**: Seed synthetic forms/users/responses in staging `<db_name>` (non-destructive).
4. **Gate 4 — Coordinated pre-migration backup**: `docker compose exec -e MINIO_BUCKET=<bucket> backup node /backup/scripts/backup.mjs`; verify `BACKUP_COMPLETE.json` + `manifest.json`.
5. **Gate 5 — Managed-index migration**: `docker compose stop server client`, run `migrate.js status/plan`, then `migrate.js migrate --db-name=<name> --confirm-migrate`.
6. **Gate 6 — Startup compatibility verification**: Start `server` with `INDEX_MANAGEMENT_MODE=managed`, verify `checkSchemaCompatibility` (`COMPATIBLE`, `enforce`) and `/api/health/ready` (`200`).
7. **Gate 7 — Application behavior & index verification**: Verify all 25 baseline indexes exist and app CRUD works.
8. **Gate 8 — Migration-aware backup & restore validation**: Take post-migration backup, test `restore.mjs --confirm-restore=YES` into disposable target DB/bucket, verify `schema_migrations` preserved.
9. **Gate 9 — Teardown & final evidence review**: `docker compose down` (preserving or cleaning synthetic volumes per authorization) and archive evidence.
