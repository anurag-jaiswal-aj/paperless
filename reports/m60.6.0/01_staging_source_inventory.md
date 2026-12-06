# M60.6.0 — Staging Source Inventory

- **MongoDB**: `paperless_staging` (`rs0`, `isWritablePrimary: true`), collections: `users` (1), `forms` (1 published), `questions` (3), `responses` (1).
- **MinIO**: Bucket `paperless-staging`, volume `paperless_minio_data` (`/data`, `healthy`).
- **Backup Spool**: `/backup/spool` (`165.7G` free).
