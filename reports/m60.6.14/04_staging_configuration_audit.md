# M60.6.14 — Staging Configuration Audit (Agent C)

- **`.env.staging`**: Defines 22 variables (`STAGING_PORT`, `NODE_ENV`, `PORT`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SAMESITE`, `MONGO_URI`, `FRONTEND_URL`, `TRUSTED_ORIGINS`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MAX_FILE_SIZE`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `RESEND_API_KEY`, `EMAIL_FROM`, `VITE_API_URL`, `VITE_BACKEND_URL`, `PAPERLESS_INGRESS_SECRET`). `BACKUP_INTERNAL_TOKEN` is **absent**.
- **`docker-compose.staging.yml`**: Already wires `BACKUP_INTERNAL_TOKEN=${BACKUP_INTERNAL_TOKEN:-}` into both `server` (line 142) and `backup` (line 200).
- **No Compose file edits required.**
