# M60.6.6 — Docker Network & Port Audit (Agent C)

- `paperless-backup-1` has `API_BASE_URL=http://server:5000` (`docker-compose.yml:215-245`).
- `http://server:5000/api/health/ready` succeeded, proving `server:5000` is reachable; the `404` came from Express inside the stale `paperless-server` container.
