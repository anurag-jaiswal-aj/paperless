# M51 — Migration Runner & History

- `status` and `plan` are strictly read-only.
- `migrate` requires `--confirm-migrate`, explicit `--db-name`, and `MIGRATION_MONGO_URI` (never defaults to production or staging; `sanitizeMongoUri` strips credentials).
- `schema_migrations` records `id`, `version`, `name`, `checksum`, `status`, `startedAt`, `completedAt`, `executionDurationMs`, `ownerId`, and `error`.
- Modified historical migrations fail closed with `MIGRATION_CHECKSUM_MISMATCH`.
