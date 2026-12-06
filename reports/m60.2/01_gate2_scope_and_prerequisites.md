# M60.2 — Gate 2 Scope & Prerequisites

## Gate 2 Definition (from `reports/m60.0/04_gated_execution_plan.md`)
- **Purpose**: Start the staging Compose stack (`mongo`, `minio`, `minio-init`, `server`, `client`, `backup`) and verify `/api/health/ready` returns HTTP `200`.
- **Resources Affected**: `paperless-mongo-1`, `paperless-server-1`, `paperless-client-1`, `paperless-minio-1` (already `Up 6 hours (healthy)` — should remain untouched if healthy), `paperless-minio-init-1`, and `backup`. Existing volumes (`paperless_staging_mongo_data`, `paperless_staging_minio_data`, `paperless_staging_backup_spool`) are preserved.

## Unresolved Prerequisite Discovered
- `docker compose --env-file .env.staging ps -a` exited with code `1`:
  `required variable PAPERLESS_INGRESS_SECRET is missing a value: PAPERLESS_INGRESS_SECRET must be set` (for `backup`, `client`, `server`).
- **Action Required Before Gate 2**: Operator must set `PAPERLESS_INGRESS_SECRET` in `.env.staging` (or export it in the shell) before authorizing Gate 2 execution.
