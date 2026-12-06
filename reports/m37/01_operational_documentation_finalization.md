# M37 — Operational Documentation & Backup/Restore Runbook Finalization

## Executive Summary
- **Verdict:** **PASS**
- Updated `docs/operations/self-hosting-runbook.md` with verified M36 backup, restore, namespace-mapping, post-restore verification, staging teardown, and troubleshooting procedures.
- Documentation-only milestone: no application code, tests, Dockerfiles, Compose files, scripts, or infrastructure were modified or executed.

## Repository Baseline & Preservation
- **`PROJECT_CONTEXT_HANDOVER.md` SHA-256 (Before & After):** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)
- **No Git state-mutating commands** were executed.

## Documentation Changes
- `docs/operations/self-hosting-runbook.md`:
  - **Running a Backup:** Added required env vars, `MINIO_BUCKET` flag, artifact layout (`mongo/<sourceDb>/*.bson`, `objects/`, `manifest.json`, `BACKUP_COMPLETE.json`), and partial-backup distinction.
  - **Running a Restore:** Added prominent destructive-operation warning, `--confirm-restore=YES`, M36.4.3 namespace-mapping explanation (`--nsInclude`, `--nsFrom`, `--nsTo`, URI path stripping, zero-restore detection), and Post-Restore Verification Checklist.
  - **Staging Teardown Guidance:** Documented `docker compose down` (volume-preserving) vs `down -v` (destructive) and volume-presence vs content-integrity distinction.
  - **Backup & Restore Troubleshooting:** Added 5 verified failure modes (`mcli` symlink, `mongorestore` namespace mapping, incomplete backup, manifest/checksum mismatch, quiescence failure).

## Validation
- `git diff --check docs/operations/self-hosting-runbook.md`: **PASSED** (exit code `0`, no whitespace errors).
- No Docker, MongoDB, MinIO, backup, or restore commands were executed.
