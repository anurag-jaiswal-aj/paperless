# M33 Implementation: Restore Script and Destination Lifecycle

**Modified Files:**
- `backup/scripts/restore.mjs`
- `server/src/services/restoreTooling.test.js`

## 1. Changes Implemented

### 1.1 `backup/scripts/restore.mjs`
- **`BACKUP_DIR` fallback & path validation (`validateRestoreArgs`):**
  - Falls back to `env.BACKUP_DIR` when `--target-dir=<path>` is omitted.
  - Rejects empty paths or paths containing null bytes (`\0`) with `RESTORE_EXIT_CODES.INVALID_ARGS`.
- **Source directory lifecycle validation (`validateTargetDirectory`):**
  - Verifies the target backup directory exists (`fs.stat`), is a directory (`isDirectory()`), and is non-empty (`fs.readdir`) before reading `manifest.json` or running any restore commands.
  - Never modifies, overwrites, or deletes pre-existing files in the backup source directory.
- **Path traversal hardening (`verifyManifest`):**
  - Rejects null bytes (`\0`) in `entry.path` in addition to existing `path.isAbsolute`, `..` segment, and `path.resolve` boundary checks.
- **Per-invocation `mc` config isolation (`runRestore`):**
  - Creates an isolated temporary config directory via `fs.mkdtemp(path.join(os.tmpdir(), 'paperless-mc-'))`.
  - Enforces `0o700` permissions with `fs.chmod(mcConfigDir, 0o700)`.
  - Passes `--config-dir <mcConfigDir>` to `mc mirror --overwrite` and `MC_CONFIG_DIR: mcConfigDir` in `execCommand` `env` options, supporting `read_only: true` container filesystems.
  - Cleans up `mcConfigDir` in a `finally` block (`fs.rm(mcConfigDir, { recursive: true, force: true })`) on both success and failure.

### 1.2 `server/src/services/restoreTooling.test.js`
- Extended `createMockFs` with `stat`, `readdir`, `mkdtemp`, `chmod`, and `rm` mocks.
- Added tests for:
  - `BACKUP_DIR` env fallback when `--target-dir` is omitted.
  - Missing, empty, non-directory, and null-byte source paths rejected before running commands.
  - Absolute, backslash traversal (`..\outside.txt`), and null-byte manifest entry paths rejected with `MANIFEST_INVALID`.
  - Per-invocation `mc` config isolation (`0700` permissions, `--config-dir`, `MC_CONFIG_DIR`, and cleanup on both success and `mc` failure).

## 2. Verification
- Executed `npx vitest run server/src/services/restoreTooling.test.js`: **15 passed (15)**.
- No live `mongorestore`, `mc`, or external services were invoked.
