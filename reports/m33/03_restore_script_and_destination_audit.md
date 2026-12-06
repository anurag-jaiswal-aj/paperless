# M33 Audit: Restore Script and Destination Lifecycle

**Files Audited:**
- `backup/scripts/restore.mjs`
- `server/src/services/restoreTooling.test.js`

## 1. Current State & Findings

### 1.1 `--target-dir` / `BACKUP_DIR` Handling
- `validateRestoreArgs(argv, env)` currently parses `--target-dir=<path>` from `argv` only. It does **not** fall back to `env.BACKUP_DIR` when `--target-dir` is omitted.
- `targetDir` is not validated on disk before `verifyManifest` (e.g., checking for null bytes, existence, `isDirectory()`, or non-empty directory).

### 1.2 Manifest Verification & Destructive Commands
- `verifyManifest(targetDir, fsAdapter)` reads `manifest.json`, validates JSON and non-empty `files` array, checks for path traversal (`path.isAbsolute`, `..` segments, `path.resolve` prefix check), requires both `mongo/` and `objects/` entries, and verifies SHA-256 checksums for every listed file.
- `runRestore` executes `verifyManifest` **before** any destructive command (`mongorestore --drop` and `mc mirror --overwrite`).
- `--confirm-restore=YES` (exact case) is strictly required; otherwise `CONFIRMATION_REQUIRED` (exit code `2`) is thrown before any command runs.
- Explicit target MongoDB URI (`--target-mongo-uri` or `RESTORE_TARGET_MONGO_URI`) and MinIO bucket (`--target-s3-bucket` or `RESTORE_TARGET_MINIO_BUCKET`) plus `MINIO_ALIAS` are required, and ambiguous CLI vs. env values are rejected.

### 1.3 `mc` Configuration Under `read_only: true`
- **Gap:** `runRestore` currently invokes `execCommand('mc', ['mirror', '--overwrite', objectsDir, destTarget])` without a per-invocation `--config-dir` or `MC_CONFIG_DIR`.
- Under a `read_only: true` container root filesystem, `mc` attempts to write to `~/.mc` and fails.
- **Fix:** Create a per-invocation temporary `mc` config directory via `fs.mkdtemp`, enforce `0700` permissions via `fs.chmod`, pass `--config-dir` (and `MC_CONFIG_DIR` in `execCommand` env), and remove the temporary directory in a `finally` block so pre-existing files are never touched and temp state is always cleaned up.

### 1.4 Test Coverage Gaps in `restoreTooling.test.js`
- Existing tests cover valid restore, confirmation, ambiguous/missing target flags, missing/invalid/empty manifest, `../outside.txt` traversal, missing `mongo/`/`objects/`, checksum mismatch, and `mongorestore`/`mc` failure wrapping.
- Missing tests for:
  - `BACKUP_DIR` fallback when `--target-dir` is omitted
  - Missing, empty, non-directory, or invalid source paths (`targetDir`)
  - Additional path traversal patterns (e.g., absolute paths, Windows-style `..\`, null bytes)
  - `mc` config isolation (`0700` permissions, `--config-dir` / `MC_CONFIG_DIR`, cleanup on both success and failure)
