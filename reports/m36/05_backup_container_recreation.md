# M36.3.2 — Backup Container Recreation & Verification

## 1. Executed Command
- **Command:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging up -d --no-deps backup`
- **Exit Code:** `0` (`paperless-m34-staging-backup-1` recreated and started; other 5 services untouched)

## 2. Container Verification
- **Runtime Identity:** `uid=10001(backup) gid=10001(backup)`
- **MinIO Client:** `/usr/local/bin/mc -> /usr/bin/mcli` (`mc version RELEASE.2024-05-24T09-08-49Z`)
- **Spool & Partial Artifact:** `/backup/spool/backup-2026-12-01T15-31-08-310Z-34c9b12b` remains untouched
- **Application Readiness:** `GET http://127.0.0.1:18080/api/health/ready` -> **HTTP 200**

## 3. Preservation
- No `backup.mjs`, `restore.mjs`, seeding, or cleanup was executed.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
