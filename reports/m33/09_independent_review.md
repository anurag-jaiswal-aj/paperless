# M33 Independent Security and Runtime Review

**Reviewer:** Agent D (Independent Security & Runtime Reviewer)
**Date:** 2026-12-01
**Verdict:** **PASS**

## 1. Automated Verification
Executed `npx vitest run server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js`:
- `server/src/services/backupTooling.test.js`: **15 passed**
- `server/src/services/restoreTooling.test.js`: **15 passed**
- **Total:** 30/30 tests passed.

## 2. Security & Runtime Findings

### 2.1 `mc` Configuration Isolation & Cleanup
- **`backup/scripts/backup.mjs`:** Uses `env.MC_CONFIG_DIR` (falling back to `os.tmpdir()`) to create a per-invocation directory `paperless-mc-<uuid>` with `mode: 0o700` and explicit `fs.chmod(mcConfigDir, 0o700)`. Passes `--config-dir <mcConfigDir>` and `{ env: { ...env, MC_CONFIG_DIR: mcConfigDir } }` to `mc`. Cleaned up in `finally` via `fs.rm(mcConfigDir, { recursive: true, force: true }).catch(() => {})` without touching user data.
- **`backup/scripts/restore.mjs`:** Creates a per-invocation `mcConfigDir` via `fs.mkdtemp(path.join(os.tmpdir(), 'paperless-mc-'))`, enforces `0o700` via `fs.chmod`, passes `--config-dir` and `MC_CONFIG_DIR`, and removes only `mcConfigDir` in `finally`.

### 2.2 `BACKUP_DIR` Mount Root & Overwrite Protection
- **`backup/scripts/backup.mjs`:** Checks `fs.access(config.backupDir)`.
  - If missing: uses `config.backupDir` directly.
  - If existing and empty (e.g., `/backup/spool` volume mount root): creates a unique timestamped subdirectory `backup-<timestamp>-<uuid8>`.
  - If existing and non-empty: fails fast with `EXIT_CODES.DESTINATION_EXISTS` (exit code `2`) to prevent overwriting existing backups.

### 2.3 `restore.mjs` Safety & Integrity Controls
- Enforces `--confirm-restore=YES`, explicit `--target-mongo-uri` / `--target-s3-bucket` / `MINIO_ALIAS`, and rejects NUL-byte (`\0`) target paths.
- `validateTargetDirectory` refuses missing, non-directory, or empty backup directories before any manifest or restore operations.
- `verifyManifest` runs prior to `mongorestore` and `mc mirror`, rejects path traversal, requires `mongo/` and `objects/`, and verifies SHA-256 checksums.
- `redactSecrets` is applied to logger output and wrapped error messages.

### 2.4 Compose Runtime Contract & Runbook Alignment
- **`docker-compose.yml` (`backup` service):** Maintains `user: "10001:10001"`, `read_only: true`, `tmpfs: - /tmp:mode=1777,size=128M`, `security_opt: [no-new-privileges:true]`, `cap_drop: [ALL]`, `MC_CONFIG_DIR=/tmp/mc-config`, and `BACKUP_DIR=/backup/spool` backed by `backup_spool:/backup/spool`.
- **`docs/operations/self-hosting-runbook.md`:** Accurately documents `10001:10001`, `read_only: true`, `MC_CONFIG_DIR=/tmp/mc-config`, `BACKUP_DIR=/backup/spool`, and `--confirm-restore=YES`.
