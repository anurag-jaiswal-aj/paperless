# M63.1 Security & Secret Hygiene Report

## Summary
- **Startup Fail-Closed Validation (`server/src/server.js`)**: `validateStartupConfig` enforces `MONGO_URI`, `JWT_SECRET` (>=32 chars), `JWT_REFRESH_SECRET` (>=32 chars, distinct from `JWT_SECRET`), `FRONTEND_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `WEBHOOK_ENCRYPTION_KEY` in `production` and `staging`.
- **Docker Compose Wiring (`docker-compose.yml`)**: `WEBHOOK_ENCRYPTION_KEY=${WEBHOOK_ENCRYPTION_KEY:?WEBHOOK_ENCRYPTION_KEY must be set}` is wired into `server.environment` alongside `PAPERLESS_INGRESS_SECRET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`.
- **Staging Secret File**: `.env.staging` permissions verified at `600`.
- **Ingress & Transport Controls**:
  - `PAPERLESS_INGRESS_SECRET` required in Docker Compose.
  - `TRUST_PROXY` configurable (default `1`).
  - `COOKIE_SAMESITE` configurable (default `lax`).
  - Sensitive-data redaction policy in `server/src/utils/redactionPolicy.js`.
  - SSRF guard in `server/src/utils/ssrfGuard.js` and webhook payload/secret encryption in `server/src/utils/webhookCrypto.js`.
