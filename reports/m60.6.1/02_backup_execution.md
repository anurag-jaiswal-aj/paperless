# M60.6.1 — Backup Execution

- **Command**: `docker compose --env-file .env.staging exec -T -e MINIO_BUCKET=paperless-staging backup node /backup/scripts/backup.mjs`
- **Exit Code**: `1`
- **Output**: `Missing required MinIO client configuration: MC_HOST_paperless`
- **Action**: Stopped immediately per Section 4 failure-handling rules without retrying or modifying configuration.
