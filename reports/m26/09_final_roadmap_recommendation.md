# M26 Final Roadmap Recommendation

## 1. Overall Self-Hosting Readiness Verdict

**Ready with limitations** for container/runtime deployment, observability, and persistence; **Not ready** for turnkey backup, restore, and upgrades.

## 2. Recommended Next Milestone: **M27 — Self-Hosting Backup/Restore Tooling, Secret Hardening & Operator Runbooks**

### Scope
1. **Coordinated Backup & Restore Tooling/Runbook:**
   - Document (and/or script in `backup/`) the coordinated quiescence → `mongodump` + MinIO snapshot → release/recover workflow, plus a step-by-step restore runbook that avoids MongoDB/S3 state skew.
2. **Secret Hardening:**
   - Remove weak default values for `PAPERLESS_INGRESS_SECRET` and `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` (`minio_admin`/`minio_password`) from `.env.example` and `docker-compose.yml` (or require explicit values via `:?`).
3. **Operator Documentation:**
   - Add a Docker Compose self-hosting quickstart to `README.md` (or `docs/deployment/self-hosting.md` linked from `README.md`).
   - Add an upgrade & rollback runbook under `docs/operations/`.

### Exclusions
- No live Docker/production infrastructure mutations; no unrelated product features.

### Initial Acceptance Criteria
1. Coordinated backup and restore runbook (and any `backup/` scripts) reviewed and documented.
2. `.env.example` and `docker-compose.yml` no longer silently default to `minio_admin`/`minio_password` or `paperless_internal_ingress_secret_default`.
3. `README.md` includes a clear Docker Compose self-hosting quickstart and links to backup/restore and upgrade/rollback runbooks.
4. All existing test suites (`test:server`, `test:client`, `test:reconciliation`, `lint`, `build:client`) remain green and `PROJECT_CONTEXT_HANDOVER.md` SHA-256 remains unchanged.
