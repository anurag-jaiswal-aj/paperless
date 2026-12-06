# M26 Installation & Deployment Audit

Inspected `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, `backup/Dockerfile`, `docker-compose.yml`, `.env.example`, `README.md`, `docs/deployment/resource-requirements.md`.

## Findings
- **Container Hardening (Verified Strong):** `server` (`USER node`, `1000:1000`), `backup` (`USER 10001:10001`), `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `tmpfs` `/tmp`, isolated `frontend-network` and `backend-network`, loopback-only host port `${HOST_BIND:-127.0.0.1}:${PORT:-8080}:80`.
- **[Medium] Missing Docker Compose Self-Hosting Quickstart in `README.md`:** `README.md` only documents local Node.js development setup (`npm run install:all`, `npm run server`, `npm run client`) with no step-by-step `docker compose` production setup guide.
- **[Low] Unpinned `:latest` Image Tags (`docker-compose.yml`):** `cgr.dev/chainguard/minio:latest` and `paperless-backup:latest` use mutable `:latest` tags.
