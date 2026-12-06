# M30 Operator Readiness Checklist

- Prerequisites, `.env` creation, secret generation (`openssl rand -hex 32`), `docker compose up -d`, `/api/health/ready`, reverse proxy/HTTPS, and persistent volumes: **Documented** (`README.md` + `self-hosting-runbook.md`).
- Coordinated backup & restore, upgrade/rollback, logs, graceful shutdown: **Documented** (`self-hosting-runbook.md`), **Unverified against live Docker/MongoDB/MinIO**.
- Turnkey `backup` container execution: **Not Ready** (`mongodump`, `mongorestore`, `mc` not installed in `backup/Dockerfile`).
