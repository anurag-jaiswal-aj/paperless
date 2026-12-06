# M60.7.0 — Schema and Index Compatibility

- Staging server is in `LEGACY_UNMANAGED` mode (`SCHEMA_COMPATIBILITY_MODE=legacy`).
- `000001_baseline_indexes.mjs` idempotently ensures baseline indexes on `users`, `forms`, `questions`, `responses`, and supporting collections.
- Rollback/recovery path: restore from Gate 4 backup `backup-2026-12-05T10-25-07-671Z-bf9aaf3e`.
