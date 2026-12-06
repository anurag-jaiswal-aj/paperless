# M26 Security & Operations Audit

Inspected `.env.example`, `docker-compose.yml`, `server/src/server.js`, `ingressGate.js`, `csrfProtection.js`, `client/nginx.conf`, `logger.js`, `responseController.js`.

## Findings
- **Runtime Security & Health (Verified Strong):** `resolveTrustProxy`, `csrfProtection`, `express-rate-limit`, `X-Paperless-Ingress-Secret` (`timingSafeEqual`), `/api/health/ready` (DB primary + S3 check), structured NDJSON logging with redaction, and 7-step `SIGTERM`/`SIGINT` graceful shutdown.
- **[Medium] Default/Weak Secret Fallbacks (`.env.example`, `docker-compose.yml`, `server.js`):** `PAPERLESS_INGRESS_SECRET` defaults to `paperless_internal_ingress_secret_default`; `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` default to `minio_admin`/`minio_password`; `server.js` does not reject known default values or require `PAPERLESS_INGRESS_SECRET` at startup.
- **[Medium] Untracked `setImmediate` Email (`responseController.js:1162-1180`):** Post-commit notification emails are not tracked by graceful shutdown draining.
- **[Medium] No General Upgrade / Rollback Runbook:** No operator guide for upgrading container versions, schema compatibility, or rolling back.
