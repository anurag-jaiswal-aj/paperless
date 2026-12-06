# M60.8.1 — Configuration and Compose Audit

- `docker compose --env-file .env.staging up -d --no-deps server` recreates only `paperless-server` (`--no-deps` leaves `mongo`, `minio`, and `backup` untouched).
- Setting `INDEX_MANAGEMENT_MODE=managed` and `SCHEMA_COMPATIBILITY_MODE=enforce` in `.env.staging` (`0600`) disables Mongoose `autoIndex` and enforces `COMPATIBLE` schema startup.
