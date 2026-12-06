# M60.8.0 — Operational Safety and Risk Assessment

- `INDEX_MANAGEMENT_MODE=managed` disables Mongoose `autoIndex` (`autoIndex: false`); future index changes must use migrations.
- `000001_baseline_indexes` is already applied in `paperless_staging`, so `checkSchemaCompatibility` will return `COMPATIBLE` under `enforce`.
- Rollback: unset `INDEX_MANAGEMENT_MODE` / `SCHEMA_COMPATIBILITY_MODE` (reverts to `legacy`) and recreate `server` with `--no-deps`.
