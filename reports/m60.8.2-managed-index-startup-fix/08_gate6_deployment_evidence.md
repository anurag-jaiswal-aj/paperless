# M60.8.2 — Gate 6 Deployment Evidence

- Updated `.env.staging` (`0600`) with `INDEX_MANAGEMENT_MODE=managed` and `SCHEMA_COMPATIBILITY_MODE=enforce`.
- Rebuilt and recreated only `paperless-server-staging` via `docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --no-deps --build server` (exit `0`).
