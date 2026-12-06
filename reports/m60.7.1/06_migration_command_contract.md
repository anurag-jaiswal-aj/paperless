# M60.7.1 — Migration Command Contract

- Intended command (not executed):
  `docker compose --env-file .env.staging exec -T server node scripts/migrate.js apply --target-db paperless_staging --confirm-migrate=YES`
- Resolves to `/app/scripts/migrate.js`, targets `paperless_staging`, and requires `--confirm-migrate=YES`.
