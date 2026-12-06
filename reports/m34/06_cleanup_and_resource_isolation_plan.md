# M34 Cleanup and Resource Isolation Plan (Proposed — Not Executed)

1. **Scope:** Clean up **only** resources belonging to Compose project `paperless-m34-staging` (`paperless-m34-staging_staging_mongo_data`, `paperless-m34-staging_staging_minio_data`, `paperless-m34-staging_staging_backup_spool`, `paperless-m34-staging_staging-frontend-network`, `paperless-m34-staging_staging-backend-network`).
2. **Prohibited:** Never run `docker system prune`, `docker volume prune`, or `docker network prune`.
3. **Evidence Preservation:** Export/archive backup logs, `manifest.json`, `BACKUP_COMPLETE.json`, and verification hashes before teardown.
4. **Approval Gate:** **[APPROVAL GATE 5]** Explicit user authorization required before running `docker compose -p paperless-m34-staging -f docker-compose.staging.yml down -v`.
