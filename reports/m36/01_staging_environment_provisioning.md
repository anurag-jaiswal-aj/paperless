# M36.1 Staging Environment Provisioning

## 1. Environment File Creation & Permissions
- **File:** `.env.m34-staging` (newly created with `flag: "wx"` exclusive creation)
- **Permissions:** `0600` (`-rw-------`)
- **Git Ignore Verification:** `git check-ignore -v .env.m34-staging` -> `.gitignore:45:.env.m34-staging` (**IGNORED**)

## 2. Secret Generation & Configuration Completeness
- Generated independent cryptographically random secrets using Node.js `crypto.randomBytes(32)` for `JWT_SECRET`, `JWT_REFRESH_SECRET`, `BACKUP_INTERNAL_TOKEN`, `S3_ACCESS_KEY_ID` (`staging_minio_` + random hex), and `S3_SECRET_ACCESS_KEY`.
- Configured staging-only values: `NODE_ENV=staging`, `STAGING_PORT=18080`, `FRONTEND_URL=http://127.0.0.1:18080`, `S3_BUCKET=paperless-staging`, `MINIO_BUCKET=paperless-staging`, `MINIO_ALIAS=stagingminio`, `MC_HOST_stagingminio=http://<staging_user>:<staging_pass>@minio:9000`, `BACKUP_DIR=/backup/spool`, `MC_CONFIG_DIR=/tmp/mc-config`, `API_BASE_URL=http://server:5000`.
- No secret values are recorded in this report.

## 3. Non-Mutating Compose Validation
- **Command:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging config --quiet`
- **Exit Code:** `0` (all required variables resolved; no missing-variable warnings).

## 4. Preservation & Isolation
- No Docker containers, volumes, or networks were started, created, or modified.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
