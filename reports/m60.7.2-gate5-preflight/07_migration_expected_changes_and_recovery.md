# M60.7.2 — Migration Expected Changes and Recovery

- `000001_baseline_indexes` idempotently ensures baseline indexes on `paperless_staging` collections and records `status: applied` in `schema_migrations`.
- Recovery path: restore from Gate 4 backup `backup-2026-12-05T10-25-07-671Z-bf9aaf3e`.
