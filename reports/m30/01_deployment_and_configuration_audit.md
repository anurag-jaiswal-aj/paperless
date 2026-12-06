# M30 Deployment & Configuration Audit

- **Blocker (Fixed in M30):** `docker-compose.yml:104-112` had a self-referential `server: condition: service_healthy` in `server.depends_on`. Removed in M30.
- **High (Remaining):** `backup/Dockerfile:6-8` lacks `mongodump`, `mongorestore`, and `mc`; `docker-compose.yml:233` requires `S3_BUCKET` via `:?` while other services default to `paperless`; `JWT_SECRET`/`JWT_REFRESH_SECRET`/`FRONTEND_URL` lack `:?` guards in `docker-compose.yml` (fail at runtime in `server.js` instead).
- **Medium (Fixed in M30):** `README.md:280,290,292` drifted (`MONGO_ROOT_PASSWORD`, `5001`, `CLIENT_URL`, `CORS_ORIGINS`); aligned to `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`, `8080`, `FRONTEND_URL`, `TRUSTED_ORIGINS`.
- **Medium (Remaining):** Unpinned `:latest` MinIO tags; missing `read_only`/`cap_drop`/memory limits on `client`, `mongo`, `minio`.
