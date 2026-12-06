# M26 Consolidated Findings

- **Critical:** 0
- **High:** 2 (`backup` container is a `sleep infinity` stub with no backup tools/scripts; no operator backup/restore runbook for coordinated MongoDB + MinIO recovery).
- **Medium:** 4 (default/weak secret fallbacks in `.env.example`/`docker-compose.yml` + `server.js` not rejecting defaults; missing Docker Compose quickstart in `README.md`; missing general upgrade/rollback runbook; untracked `setImmediate` email in `responseController.js`).
- **Low:** 1 (mutable `:latest` image tags in `docker-compose.yml`).
- **Unverified Operational Properties (Not Executed):** Live `docker compose up`, physical `mongodump`/MinIO snapshot & restore, and live reverse-proxy TLS termination (read-only audit).
