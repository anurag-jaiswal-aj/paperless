# M36.4 Gate 3 — Isolated Restore Targets Provisioned

## 1. Preflight & Preservation
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)
- `.env.m34-staging`: `0600`, git-ignored
- Confirmed `paperless_staging_restore` and `paperless-staging-restore` did not pre-exist.

## 2. Provisioning Commands & Results
- **MongoDB (`paperless_staging_restore`):**
  - Command: `docker exec paperless-m34-staging-mongo-1 mongosh --quiet --eval 'db.getSiblingDB("paperless_staging_restore").createCollection("__restore_target_probe__")'`
  - Exit Code: `0` (`{ ok: 1 }`)
  - Initialization Marker: empty `__restore_target_probe__` collection (`0` application documents).
- **MinIO (`paperless-staging-restore`):**
  - Command: `docker exec paperless-m34-staging-backup-1 sh -c 'mkdir -p /tmp/mc-g3 && chmod 700 /tmp/mc-g3 && mc --config-dir /tmp/mc-g3 mb stagingminio/paperless-staging-restore; rm -rf /tmp/mc-g3'`
  - Exit Code: `0` (`Bucket created successfully stagingminio/paperless-staging-restore.`)
  - Object Count: `0`

## 3. Source & Backup Preservation
- `paperless_staging`: `users: 1, forms: 1, responses: 1` (intact)
- `paperless-staging`: `m34-synthetic-upload.txt` (`53B`, intact)
- `/backup/spool/backup-m36-retry` and `backup-2026-12-01T15-31-08-310Z-34c9b12b` remain untouched.
- No restore was executed; no cleanup was performed.
