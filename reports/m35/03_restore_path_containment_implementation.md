# M35 — Restore Symlink and Path Containment Implementation Report

## Summary

Implemented symlink rejection and `realpath`-based path containment in `backup/scripts/restore.mjs` and added focused unit tests in `server/src/services/restoreTooling.test.js`.

## Changes Implemented

### 1. `backup/scripts/restore.mjs`
- **`validateTargetDirectory(targetDir, fsAdapter = fsPromises)`**:
  - Uses `fsAdapter.lstat` (falling back to `fsAdapter.stat` if `lstat` is unavailable) to reject symlinked restore root directories (`stats.isSymbolicLink()`) with `RESTORE_EXIT_CODES.INVALID_ARGS`.
  - Resolves `fsAdapter.realpath` (when available) to canonicalize the target directory path before reading directory entries.
- **`assertNotSymlinkAndContained(targetPath, rootDir, fsAdapter, exitCode, label)`**:
  - Shared helper that checks `lstat` (falling back to `stat`) to reject symlinks (including broken symlinks, where `lstat` succeeds and `isSymbolicLink()` returns `true`).
  - Resolves `fsAdapter.realpath` (when available) and verifies that the resolved path remains strictly contained within `rootDir` (`isInsideDir`), catching parent-directory symlink redirection and broken symlinks (`ENOENT` on `realpath`).
- **`verifyManifest(targetDir, fsAdapter = fsPromises)`**:
  - Canonicalizes `resolvedTargetDir` via `fsAdapter.realpath` (when available).
  - Validates `manifest.json`, `mongo/`, and `objects/` directories with `assertNotSymlinkAndContained` (`RESTORE_EXIT_CODES.MANIFEST_INVALID`).
  - Validates every `entry.path` in `manifest.files` with `assertNotSymlinkAndContained` prior to reading and computing SHA-256 checksums.
  - Preserves existing manifest SHA-256 verification before `mongorestore --drop` and `mc mirror --overwrite`, `--confirm-restore=YES`, and explicit target URI/bucket requirements.

### 2. `server/src/services/restoreTooling.test.js`
Added 5 focused tests covering:
- Symlinked restore root rejection (`INVALID_ARGS`, no destructive commands executed).
- Symlinked `manifest.json` rejection (`MANIFEST_INVALID`).
- Symlinked nested artifact rejection (`MANIFEST_INVALID`).
- Broken symlink in manifest entries (`MANIFEST_INVALID`).
- Parent-directory symlink redirection via `realpath` containment (`MANIFEST_INVALID`).

## Verification

Ran:
```bash
npx vitest run --project server server/src/services/restoreTooling.test.js
```
Result: **1 test file passed, 20 tests passed** (15 existing + 5 new).

## Residual TOCTOU Limitations

- **Time-of-Check to Time-of-Use (TOCTOU) window**: `lstat`, `realpath`, `readFile`, and the external `mongorestore` / `mc mirror` subprocesses execute sequentially on path strings rather than pinned file descriptors (`O_NOFOLLOW` / `openat`). An attacker with write access to the backup directory during the restore window could swap a verified file or directory for a symlink between `verifyManifest` and `mongorestore`/`mc mirror`.
- **Mitigation**: Run restores from a staging directory owned by the restore user with restricted permissions (`0700` / `0750`) where untrusted actors cannot modify files concurrently.
