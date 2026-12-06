# M60.3.2 — Readiness Evidence

- **Authenticated `curl --config -` to `http://localhost:5000/api/health/ready`**: `curl_exit=22`, `http_status=403`.
- **Compose State (`docker compose --env-file .env.staging ps -a`, exit `0`)**:
  - `paperless-mongo-1`: `Up 14 minutes (healthy)`
  - `paperless-minio-1`: `Up 14 minutes (healthy)` (ID `199c4da4cb33...`)
  - `paperless-minio-init-1`: `Exited (0) 14 minutes ago`
  - `paperless-server`: `Up 14 minutes (healthy)`
  - `paperless-client-1`: `Up 14 minutes (healthy)` (`127.0.0.1:5000->80/tcp`)
  - `paperless-backup-1`: `Up 14 minutes`
