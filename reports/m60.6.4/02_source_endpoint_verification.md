# M60.6.4 — Source Endpoint Verification

- Inspected in `paperless-backup-1` (no credentials printed):
  `{"protocol":"http:","host":"minio:9000","minioAlias":"paperless","minioBucket":"paperless-staging"}`
- Confirmed `S3_ENDPOINT` targets local staging `minio:9000`, not a remote replication destination.
