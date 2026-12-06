# M60.6.16 — Closeout

**Classification: FAIL** (Gate 4 is **NOT** complete)

- **Backup ID**: `backup-2026-12-05T09-55-03-830Z-d2660608`
- **Exit Code**: `7` (`MANIFEST_FAILED`)
- **Failure**: `Backup manifest missing required artifacts (mongo: true, objects: false)` — `paperless-staging` MinIO bucket has `0` objects (`total_bytes: 0`), so `mc mirror` produced an empty `objects/` directory, which `buildManifest()` in `backup/scripts/backup.mjs` rejects.
- **MongoDB & MinIO**: `mongodump` succeeded into `.../mongo/`; `mc mirror` succeeded with `0` objects into `.../objects/`.
- **Manifest & Marker**: Neither `manifest.json` nor `BACKUP_COMPLETE.json` was published. Partial artifacts remain preserved in `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608`.
- **Quiescence & Readiness**: Quiescence was released in `finally`; `GET /api/health/ready` returned `HTTP 200`.
- **Preservation**: `paperless_staging` (`1/1/3/1`), MinIO `paperless-staging`, `.env.staging` (`600`), handover SHA-256, and `git diff --check` (`0`) are intact.
