# M27 Self-Hosting Quickstart & Runbooks

- **`README.md`:** Added `### 5. Self-Hosting with Docker Compose` covering prerequisites, `.env` creation, `openssl rand -hex 32` secret generation, `docker compose up -d`, `/api/health/ready`, reverse proxy/HTTPS, persistent volumes (`mongo_data`, `minio_data`, `backup_spool`), and link to `docs/operations/self-hosting-runbook.md`.
- **`docs/operations/self-hosting-runbook.md`:** Covers installation, required env vars, secret rotation, MongoDB + MinIO persistence, coordinated backup & restore, upgrade & rollback procedures (noting mutable `:latest` tags and DB backup compatibility), health/readiness checks, logs, graceful shutdown (including best-effort `setImmediate` email), and reverse proxy/HTTPS.
