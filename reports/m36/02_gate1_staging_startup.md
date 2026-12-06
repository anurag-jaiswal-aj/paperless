# M36.2 Gate 1 — Isolated Staging Startup

## 1. Pre-Execution Safety Checks
- Branch: `main`
- `.env.m34-staging`: present, `0600` (`-rw-------`), ignored by `.gitignore`
- `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging config --quiet`: exit code `0`
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`

## 2. Gate 1 Execution
- **Command:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging up -d`
- **Exit Code:** `0`

## 3. Service States, Health & Readiness
- `mongo` (`paperless-m34-staging-mongo-1`): **Up (healthy)**
- `minio` (`paperless-m34-staging-minio-1`): **Up (healthy)**
- `minio-init` (`paperless-m34-staging-minio-init-1`): **Exited (0)**
- `server` (`paperless-server-staging`): **Up**
- `client` (`paperless-m34-staging-client-1`): **Up**, bound to `127.0.0.1:18080->80/tcp`
- `backup` (`paperless-m34-staging-backup-1`): **Up** (idling; no backup executed)
- **Application Readiness (`GET http://127.0.0.1:18080/api/health/ready`):** **HTTP 200** (`{"success":true,"status":"ready","database":"connected","storage":"connected"}`)

## 4. Created Volumes & Networks
- **Volumes:** `paperless-m34-staging_staging_backup_spool`, `paperless-m34-staging_staging_minio_data`, `paperless-m34-staging_staging_mongo_data`
- **Networks:** `paperless-m34-staging_staging-backend-network`, `paperless-m34-staging_staging-frontend-network`

## 5. Preservation
- No backup, restore, synthetic-data seeding, or cleanup operation occurred.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
