# M40 Evidence Inventory

## Files & Reports Inspected (Read-Only)
- `backup/scripts/backup.mjs`
- `backup/scripts/restore.mjs`
- `backup/Dockerfile`
- `docker-compose.yml`
- `docker-compose.staging.yml`
- `docs/operations/self-hosting-runbook.md`
- `reports/m36/`, `reports/m38/`, `reports/m39a/`, `reports/m39b/`

## Commands Executed
- `shasum -a 256 PROJECT_CONTEXT_HANDOVER.md` -> `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (exit `0`)
- `git status --short | wc -l` -> `152` (exit `0`)
- `git diff --check` -> exit `0`
