# M33 Audit: Backup Script & MinIO (`mc`) Configuration Lifecycle

## Scope
- `backup/scripts/backup.mjs`
- `server/src/services/backupTooling.test.js`

## Findings

### 1. `mc` Invocation and `MC_CONFIG_DIR` Lifecycle (Before Fix)
- **Invocation**: `backup/scripts/backup.mjs` previously invoked `mc` via `execCommand('mc', ['mirror', '--overwrite', sourceTarget, objectsDir])`.
- **Configuration Path**: Neither `--config-dir` nor an isolated `MC_CONFIG_DIR` environment variable was passed to `mc`. Consequently, `mc` fell back to `~/.mc` (or whatever `MC_CONFIG_DIR` was inherited from the process environment).
- **Risks**:
  - In containerized or non-root environments where `$HOME` is read-only or non-writable, `mc` fails to initialize its config directory.
  - Sharing a global `MC_CONFIG_DIR` across runs risks credential/alias leakage or concurrent state corruption.

### 2. `BACKUP_DIR` and `DESTINATION_EXISTS` Behavior (Before Fix)
- **Check**: `runBackup()` previously checked `await fs.access(config.backupDir)` and threw `EXIT_CODES.DESTINATION_EXISTS` (`2`) whenever the path existed.
- **Impact on Mount Roots**: When `BACKUP_DIR=/backup/spool` is an existing mounted volume root (which exists and is empty), `fs.access` succeeded and `runBackup()` immediately aborted with `DESTINATION_EXISTS`, making it impossible to back up into a mounted volume root.
