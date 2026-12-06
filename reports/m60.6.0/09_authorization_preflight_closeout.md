# M60.6.0 — Authorization Preflight Closeout

## Classification
**READY FOR SEPARATE AUTHORIZATION**

- **Exact Command**: `docker compose --env-file .env.staging exec -e MINIO_BUCKET=paperless-staging backup node /backup/scripts/backup.mjs`
- **Required Approval Wording**: *"Authorize Gate 4: execute coordinated pre-migration backup of paperless_staging and MinIO bucket paperless-staging."*
- **Protected State**: `PROJECT_CONTEXT_HANDOVER.md` SHA-256 unchanged (`38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`), `.env.staging` mode `600`, `git diff --check` exited `0`, no mutations occurred.
- Gate 4 has **NOT** been executed.
