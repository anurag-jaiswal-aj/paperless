# M41 — Atomic Backup Completion & Safe Retention/Pruning

## 1. Atomic Completion Marker (`backup/scripts/backup.mjs`)
- `BACKUP_COMPLETE.json` is now written to `BACKUP_COMPLETE.json.tmp-<uuid>` in `targetBackupDir`, then atomically renamed to `BACKUP_COMPLETE.json` via `fs.rename()`. On failure, the temporary file is cleaned up without leaving a partial marker.

## 2. Retention & Pruning Utility (`backup/scripts/prune.mjs`)
- **CLI:** `node backup/scripts/prune.mjs --backup-root=<path> [--apply] [--keep-min=2] [--orphan-ttl-hours=24]`
- **Dry-run default:** `--apply` is required for any filesystem deletion.
- **Safety & Classification:**
  - Rejects empty, `/`, NUL-byte, `..` traversal, and symlinked `--backup-root` paths, as well as `--keep-min < 2` or `--orphan-ttl-hours <= 0`.
  - Classifies entries via `lstat` (no symlink following): `VALID_COMPLETED`, `IN_FLIGHT` (no `BACKUP_COMPLETE.json` and age `< orphanTtlHours`), `INCOMPLETE` (no `BACKUP_COMPLETE.json` and age `>= orphanTtlHours`), `INVALID`, `SYMLINKED`.
  - Preserves the newest `keepMin` (`>= 2`) `VALID_COMPLETED` backups (sorted by `completedAt` descending, tie-broken by `name` descending).
  - Revalidates each candidate immediately before `fs.rm(..., { recursive: true, force: false })`.

## 3. Documentation & Limitations
- Updated `docs/operations/self-hosting-runbook.md` with `prune.mjs` usage, dry-run default, `--apply`, and warnings that local retention does not provide off-host DR.
- **Known Limitation:** `prune.mjs` uses directory `mtimeMs` + `orphanTtlHours` for `IN_FLIGHT` detection rather than a cross-process lockfile; operators should not run `prune.mjs --apply` concurrently with an active backup.
