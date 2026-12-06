# M60.6.0 — MongoDB Backup Readiness

- Replica set `rs0` writable primary confirmed.
- `backup.mjs` captures `mongo/paperless_staging/*.bson` via `mongodump` under application quiescence.
- `schema_migrations` and `migration_checkpoints` (when created in Gate 5+) are included in `paperless_staging`.
