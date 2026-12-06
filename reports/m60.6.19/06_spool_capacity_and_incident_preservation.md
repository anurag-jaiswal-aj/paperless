# M60.6.19 — Spool Capacity and Incident Preservation

- **Spool capacity (`/backup/spool`)**: `165.7G` available (`22%` used of `223.6G`).
- **Failed M60.6.16 directory**: `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608` preserved untouched (`mongo/` and `objects/` only, no `manifest.json` or `BACKUP_COMPLETE.json`).
- **Collision-free ID**: `backup.mjs` generates `backup-<ISO>-<uuid8>` per run, which will not collide with the M60.6.16 directory.
