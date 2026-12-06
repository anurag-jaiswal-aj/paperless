# M27.1 Runtime & Configuration Audit

Inspected `backup/Dockerfile`, `docker-compose.yml`, `docs/operations/self-hosting-runbook.md`.

## Concrete Defects Found
1. **`backup/Dockerfile`:** `mongodump`, `mongorestore`, and `mc` are documented as prerequisites (`lines 6-7`) rather than installed in the Alpine base image.
2. **`docker-compose.yml` (`backup` service):** Missing `API_BASE_URL=http://server:5000`, `MINIO_ALIAS`, `MINIO_BUCKET`, `BACKUP_DIR=/backup/spool`, and `depends_on: server`.
3. **`docs/operations/self-hosting-runbook.md`:** Wrong script paths (`node backup.mjs` vs `node /backup/scripts/backup.mjs`), missing required `restore.mjs` flags, wrong port (`5001` vs `5000`/`8080`), wrong env var names (`CLIENT_URL`/`CORS_ORIGINS` vs `FRONTEND_URL`/`TRUSTED_ORIGINS`), and no distinction between mocked tests and live infrastructure validation.
