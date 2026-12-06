# M60.7.1-DEPLOY-PREFLIGHT — Server-Only Deployment Commands

1. Start dependencies (if authorized): `docker compose --env-file .env.staging up -d mongo minio client backup`
2. Rebuild & recreate only `server`: `docker compose --env-file .env.staging up -d --no-deps --build server`
