# M60.7.1-STAGING-RECOVERY — MinIO Recovery

- Command: `docker start paperless-minio-1`
- Verify: `docker inspect --format '{{.State.Status}} {{.State.Health.Status}}' paperless-minio-1` (`running healthy`).
