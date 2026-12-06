# M26 Self-Hosting Readiness Scorecard

| Category | Assessment | Notes |
|---|---|---|
| Installation | **Ready with limitations** | `docker-compose.yml` + `.env.example` are complete, but `README.md` lacks a Docker Compose quickstart. |
| Configuration | **Ready with limitations** | `.env.example` & `docker-compose.yml` have weak default fallbacks (`minio_password`, `paperless_internal_ingress_secret_default`). |
| Deployment | **Ready** | Non-root hardened containers, isolated networks, loopback port binding. |
| Security | **Ready with limitations** | Strong runtime auth/CSRF/rate-limiting/ingress, but `server.js` doesn't reject default secrets. |
| Persistence | **Ready** | Named volumes `mongo_data`, `minio_data`, `backup_spool` + `StorageJournal` & reconciliation. |
| Backup | **Not ready** | `backup` container is a stub (`sleep infinity`); no backup scripts or runbook. |
| Restore | **Not ready** | No documented restore procedure for coordinated MongoDB + MinIO recovery. |
| Observability | **Ready** | `/health`, `/api/health/ready`, NDJSON structured logging with redaction. |
| Shutdown | **Ready with limitations** | 7-step `SIGTERM`/`SIGINT` drain, except `setImmediate` email is untracked. |
| Upgrades | **Not ready** | Mutable `:latest` tags; no general upgrade/rollback runbook. |
| Documentation | **Ready with limitations** | `resource-requirements.md` and `TESTING.md` exist, but Compose quickstart, backup/restore, and upgrade docs are missing. |
