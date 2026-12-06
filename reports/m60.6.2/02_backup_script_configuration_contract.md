# M60.6.2 — Backup Script Configuration Contract

- `backup/scripts/backup.mjs` lines 95, 185, 432: reads `MC_HOST_${minioAlias}` (source MinIO alias, defaulting to `paperless`), NOT `MC_HOST_remoteminio` (which is for `replicate.mjs`).
