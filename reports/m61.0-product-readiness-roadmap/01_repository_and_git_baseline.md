# M61.0 — Repository and Git Baseline

## 1. Git State
- **Branch:** `main`
- **HEAD Commit:** `2e30fe43eb79c3373475dbf78040690533d94845`
- **Working Tree:** Modified tracked files from prior verified milestones (122 files in `git diff --stat`, `12,232` insertions, `5,129` deletions) plus untracked `reports/` and `scratch/`.
- **`git diff --check`:** Passed (exit `0`, no whitespace/conflict markers).

## 2. Protected Files & Environment State
- **`PROJECT_CONTEXT_HANDOVER.md`:** Intact, SHA-256 `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`.
- **`.env.staging`:** Intact, permissions `600` (contents not exposed).
- **Staging Infrastructure:** Intentionally torn down at M60 Gate 9 (`docker compose down` without `-v`). Persistent volumes (`paperless_mongo_data`, `paperless_minio_data`, `paperless_backup_spool`) and Gate 4 / Gate 8 backups remain preserved. Staging stack must not be assumed operational.

## 3. Repository Structure & Tooling
- **Root:** `package.json`, `vitest.config.mjs`, `docker-compose.yml`, `docker-compose.staging.yml`, `.github/workflows/ci.yml`, `.github/workflows/dependency-audit.yml`.
- **Client (`client/src/`):** React 18 + Vite + Redux Toolkit + Tailwind CSS (`App.jsx`, `pages/`, `components/`, `store/`, `utils/`, `context/`).
- **Server (`server/src/`):** Node.js + Express + Mongoose + S3/MinIO + OpenAI (`server.js`, `routes/`, `controllers/`, `services/`, `models/`, `middleware/`, `migrations/`, `utils/`).
- **Backup (`backup/`):** Standalone backup/restore/replication tooling (`backup.mjs`, `restore.mjs`, `replicate.mjs`, `prune.mjs`, `remoteLock.mjs`).
- **M60 Final Reports:** Verified present at `reports/m60.11.0-gate9-final-closeout/`.
