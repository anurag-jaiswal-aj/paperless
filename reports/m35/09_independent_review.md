# M35 Independent Security Review

**Reviewer:** Agent D (Independent Security Reviewer, read-only)  
**Date:** 2026-12-01  
**Verdict:** **PASS** (with 1 minor operational note)

- `backupTooling.test.js`: **19/19 passed**
- `restoreTooling.test.js`: **20/20 passed**
- `docker-compose.staging.yml` (`backup` service): `user: "10001:10001"`, `read_only: true`, `/tmp:mode=1777,size=128M`, `API_BASE_URL=http://server:5000`, `BACKUP_DIR=/backup/spool`, `MC_CONFIG_DIR=/tmp/mc-config`, `MINIO_ALIAS=${MINIO_ALIAS:-stagingminio}`, `MC_HOST_stagingminio=...`. Note: `MINIO_BUCKET` must be provided at invocation time (fails fast with `INVALID_CONFIG` if absent).
- `backup.mjs`: `MC_HOST_<alias>` validated as `http:`/`https:` URL, redacted in `redactSecrets`, isolated `0o700` `MC_CONFIG_DIR`, `finally` cleanup.
- `restore.mjs`: `lstat` + `realpath` symlink containment on restore root, `manifest.json`, `mongo/`, `objects/`, and all manifest entries; `--confirm-restore=YES`, explicit target URI/bucket, and SHA-256 verification before destructive commands.
