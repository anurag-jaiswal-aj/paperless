# M35 Pre-Implementation State

- **Branch:** `main`
- **HEAD:** `2e30fe43eb79c3373475dbf78040690533d94845`
- **Git Status Entries:** `148`
- **Node:** `v24.10.0`
- **npm:** `11.6.0`
- **Protected `PROJECT_CONTEXT_HANDOVER.md` SHA-256:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`

## M34 Findings Targeted in M35

1. `docker-compose.staging.yml` is missing `MC_CONFIG_DIR`, `BACKUP_DIR`, and `API_BASE_URL` on the `backup` service.
2. `backup/scripts/backup.mjs` needs explicit `MC_HOST_<alias>` validation when using an isolated, initially empty `--config-dir`.
3. `backup/scripts/restore.mjs` needs `lstat` / `realpath` symlink containment checks for `--target-dir` / `BACKUP_DIR`, `manifest.json`, and nested `mongo/` / `objects/` paths.
