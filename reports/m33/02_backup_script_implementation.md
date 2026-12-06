# M33 Implementation: Backup Script & MinIO (`mc`) Configuration Lifecycle

## Changes Implemented

### 1. `backup/scripts/backup.mjs`
- **Isolated `mc` Config Directory**:
  - Creates a per-invocation directory `paperless-mc-<uuid>` under `env.MC_CONFIG_DIR` (if set and non-empty) or `os.tmpdir()`.
  - Enforces `0o700` permissions via `fs.mkdir(..., { recursive: true, mode: 0o700 })` and `fs.chmod(mcConfigDir, 0o700)`.
  - Passes `['--config-dir', mcConfigDir, 'mirror', '--overwrite', sourceTarget, objectsDir]` and `{ env: { ...env, MC_CONFIG_DIR: mcConfigDir } }` to `execCommand('mc', ...)`.
  - Cleans up `mcConfigDir` in `finally` via `fs.rm(mcConfigDir, { recursive: true, force: true }).catch(() => {})`, preserving any pre-existing files in `MC_CONFIG_DIR`.
- **Safe `BACKUP_DIR` Handling**:
  - If `BACKUP_DIR` does not exist, uses `config.backupDir` directly.
  - If `BACKUP_DIR` exists and is empty (e.g. a mounted volume root like `/backup/spool`), creates a unique timestamped subdirectory `backup-<ISO-timestamp>-<uuid8>` inside `config.backupDir` and writes `mongo/`, `objects/`, `manifest.json`, and `BACKUP_COMPLETE.json` there.
  - If `BACKUP_DIR` exists and is non-empty, rejects with `EXIT_CODES.DESTINATION_EXISTS` (`2`).

### 2. `server/src/services/backupTooling.test.js`
- Updated the `DESTINATION_EXISTS` test to populate a file in the existing directory so it tests non-empty pre-existing destinations.
- Added unit tests for:
  - Existing empty mount root (`BACKUP_DIR`) creating a unique timestamped subdirectory.
  - `mc` config dir isolation (`--config-dir` and `MC_CONFIG_DIR` env), `0700` permissions, cleanup on success, and preservation of pre-existing files in `MC_CONFIG_DIR`.
  - `mc` config dir cleanup on `mc mirror` failure.

## Verification
- Ran `cd /Users/anurag/Developer/paperless/server && npx vitest run src/services/backupTooling.test.js`: **15/15 tests passed**.
