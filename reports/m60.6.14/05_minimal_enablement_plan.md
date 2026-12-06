# M60.6.14 — Minimal Enablement Plan

1. Add `BACKUP_INTERNAL_TOKEN=<strong-random-secret>` (<= 128 chars) to `.env.staging` (preserving mode `0600`).
2. Recreate only `server` and `backup` with `--no-deps` so both receive `BACKUP_INTERNAL_TOKEN`:
   ```sh
   docker compose --env-file .env.staging up -d --no-deps server backup
   ```
3. Verify `GET http://127.0.0.1:5000/api/health/ready` returns `HTTP 200` and `POST /api/admin/quiescence/acquire` without a token returns `HTTP 401` (not `503` or `404`).
4. After Gate 4 completes, `BACKUP_INTERNAL_TOKEN` can be removed from `.env.staging` and `server`/`backup` recreated to re-disable the admin interface.
