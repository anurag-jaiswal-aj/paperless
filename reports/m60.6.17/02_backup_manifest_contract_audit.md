# M60.6.17 — Backup Manifest Contract Audit (Agent A)

- `buildManifest()` in `backup/scripts/backup.mjs` only records `entry.isFile()`, so an empty `objects/` directory produced zero `objects/` entries, causing `runBackup()` to fail with `Backup manifest missing required artifacts (mongo: true, objects: false)` (exit `7`).
