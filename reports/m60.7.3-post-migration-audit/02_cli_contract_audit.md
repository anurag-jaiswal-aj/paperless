# M60.7.3 — CLI Contract Audit

- Canonical supported command:
  `node scripts/migrate.js migrate --db-uri="$MONGO_URI" --db-name=paperless_staging --confirm-migrate`
- `apply`, `--target-db`, and `--confirm-migrate=YES` are not supported by `server/scripts/migrate.js`.
