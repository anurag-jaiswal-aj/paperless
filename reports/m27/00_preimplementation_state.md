# M27 Pre-Implementation State

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (verified before any edits).
- Git working-tree state recorded via `git status --porcelain` (preserved from M26).
- M26 findings verified against source:
  - `backup/Dockerfile` (lines 1–31): `sleep infinity & wait` stub with only `bash curl ca-certificates tzdata`.
  - `.env.example` (lines 49, 56–57) & `docker-compose.yml` (lines 52–53, 84–85, 139, 143–144, 179, 219, 225–226): weak default fallbacks for `PAPERLESS_INGRESS_SECRET` and `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`.
  - `README.md`: lacks Docker Compose self-hosting quickstart; `docs/operations/` lacks backup/restore and upgrade/rollback runbook.

## File Ownership
- **Agent A:** `backup/Dockerfile`, `backup/scripts/backup.mjs`, `backup/scripts/restore.mjs`, `server/src/services/backupTooling.test.js`
- **Agent B:** `.env.example`, `docker-compose.yml`, `server/src/services/configHardening.test.js`
- **Agent C:** `README.md`, `docs/operations/self-hosting-runbook.md`
- **Agent D:** Read-only final review.
