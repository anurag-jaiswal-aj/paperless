# M60.6.4 — Invocation Contract

- `backup/scripts/backup.mjs` requires `MC_HOST_paperless` (`MINIO_ALIAS=paperless`) and `MINIO_BUCKET=paperless-staging`.
- `MC_HOST_paperless` is derived in-memory as `${u.protocol}//${encodeURIComponent(S3_ACCESS_KEY_ID)}:${encodeURIComponent(S3_SECRET_ACCESS_KEY)}@${u.host}` and passed only to the `backup.mjs` child process.
- Never printed or persisted.
