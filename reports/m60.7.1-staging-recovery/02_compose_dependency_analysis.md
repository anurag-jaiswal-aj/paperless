# M60.7.1-STAGING-RECOVERY — Compose Dependency Analysis

- `docker start` starts existing stopped containers without recreating them or touching `paperless-server`.
- **Services to start**: `paperless-mongo-1`, `paperless-minio-1`, `paperless-backup-1` (and `paperless-client-1` optional).
- **Service to remain stopped**: `paperless-server` (until its separate M60.7.1-deploy rebuild/recreation).
