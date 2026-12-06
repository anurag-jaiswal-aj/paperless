# M60.6.16 — Manifest and Completion Marker Verification

- Neither `manifest.json` nor `BACKUP_COMPLETE.json` was created in `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608` (only `mongo/` and `objects/` exist).
- `backup.mjs` exited with code `7` without publishing a completion marker.
