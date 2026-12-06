# M60.6.14 — Closeout

**Classification: PASS**

- **Root Cause**: `BACKUP_INTERNAL_TOKEN` is unset in `.env.staging`, causing `validateBackupToken` (`server/src/controllers/quiescenceController.js:109-122`) to fail closed with `HTTP 503` (`Backup administrative interface disabled`).
- **Smallest Staging-Only Change**: Add `BACKUP_INTERNAL_TOKEN=<strong-random-secret>` (<= 128 chars) to `.env.staging` (`0600`) and recreate only `server` and `backup` with `docker compose --env-file .env.staging up -d --no-deps server backup`.
- **Gate 4 Status**: Blocked on `BACKUP_INTERNAL_TOKEN` enablement; ready to proceed once Authorization A and Authorization B are granted separately.
