# M60.0 — Staging Deployment Readiness (Agent A)

- **Compose Services (`docker-compose.yml`)**: `mongo` (`mongo:7.0` with `--replSet rs0`), `minio`, `minio-init`, `server` (`paperless-server`, `replicas: 1`, healthcheck `/api/health/ready`), `client` (port `8080:80`), `backup` (`paperless-backup:latest`, volume `backup_spool:/backup/spool`).
- **Named Volumes**: `mongo_data`, `minio_data`, `backup_spool`.
- **Staging Lifecycle Commands** (all require future authorization):
  - Start: `docker compose up -d`
  - Health: `curl -fsS http://localhost:8080/api/health/ready`
  - Teardown (preserve volumes): `docker compose down`
