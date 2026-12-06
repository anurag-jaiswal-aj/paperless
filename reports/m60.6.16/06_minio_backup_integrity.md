# M60.6.16 — MinIO Backup Integrity

- `paperless-staging` MinIO bucket contained `0` objects (`total_bytes: 0`) before backup.
- `mc mirror` produced an empty `objects/` directory, causing `buildManifest()` in `backup/scripts/backup.mjs` to fail with `objects: false`.
