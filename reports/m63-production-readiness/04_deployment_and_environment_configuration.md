# M63 — Deployment and Environment Configuration

- **Required Production Env Vars (`server/src/server.js` `validateStartupConfig`):** `MONGO_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET` (>=32 chars, distinct), `FRONTEND_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, plus `LOGIN_PROTECTION_HMAC_SECRET` when `PROGRESSIVE_LOGIN_PROTECTION_ENABLED=true`.
- **Gap:** `WEBHOOK_ENCRYPTION_KEY` is documented in `.env.example` but not yet passed in `docker-compose.yml` `server.environment` or checked in `validateStartupConfig`.
- **Client Bundle Safety:** Only `VITE_API_URL` and `VITE_BACKEND_URL` are exposed to `client/src/`; no server secrets are in `VITE_*`.
