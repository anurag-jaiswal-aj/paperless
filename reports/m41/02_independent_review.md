# M41 — Independent Security Review

**Reviewer:** Agent D (Read-Only Independent Reviewer)  
**Verdict:** **PASS**

## Findings
- `backup/scripts/backup.mjs`: `BACKUP_COMPLETE.json` is written atomically via `BACKUP_COMPLETE.json.tmp-<uuid>` + `fs.rename`, with temp-file cleanup on failure.
- `backup/scripts/prune.mjs`:
  - Defaults to dry-run (`apply = false`); deletes only when `--apply` is passed.
  - Enforces `--keep-min >= 2` and `--orphan-ttl-hours > 0`.
  - Rejects NUL bytes, `..` traversal, filesystem root, and symlinked/non-directory `--backup-root`.
  - Uses `fs.lstat` on entries, `BACKUP_COMPLETE.json`, and `manifest.json` without following symlinks.
  - Protects `IN_FLIGHT`, `INVALID`, and `SYMLINKED` entries from deletion and excludes them from `keepMin` counts.
  - Re-validates each candidate immediately before `fs.rm(..., { recursive: true, force: false })`.
- `server/src/services/pruneTooling.test.js` and `docs/operations/self-hosting-runbook.md` are accurate and complete.
