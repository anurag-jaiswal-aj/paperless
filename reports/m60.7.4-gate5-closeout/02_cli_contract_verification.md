# M60.7.4 — CLI Contract Verification

- Canonical command:
  `docker compose --env-file .env.staging exec -T server sh -c 'node scripts/migrate.js migrate --db-uri="$MONGO_URI" --db-name=paperless_staging --confirm-migrate'`
- `--db-uri`: Explicit MongoDB connection string (never logged).
- `--db-name`: Explicit target database name.
- `--confirm-migrate`: Required explicit authorization flag for `migrate`.
