# M60.8.0 — Proposed Gate 6 Execution Plan

1. **Authorization**: Obtain explicit operator authorization to set `INDEX_MANAGEMENT_MODE=managed` and `SCHEMA_COMPATIBILITY_MODE=enforce` in `.env.staging` (or Compose) and recreate only `server` with `docker compose --env-file .env.staging up -d --no-deps server`.
2. **Startup Verification**: Inspect `paperless-server` logs for `startup.schema_compatibility_checked` (`status: COMPATIBLE`, `mode: enforce`, `appliedCount: 1`).
3. **Readiness Verification**: Verify `GET /api/health/ready` returns `HTTP 200`.
4. **Preservation**: Confirm `mongo`, `minio`, `backup`, and `paperless_staging` (`1/1/3/1`) remain untouched.
