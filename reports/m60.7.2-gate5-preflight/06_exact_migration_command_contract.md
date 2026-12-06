# M60.7.2 — Exact Migration Command Contract

```sh
docker compose --env-file .env.staging exec -T server node scripts/migrate.js apply --target-db paperless_staging --confirm-migrate=YES
```
