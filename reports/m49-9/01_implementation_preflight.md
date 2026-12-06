# M49.9 — Implementation Preflight

- **Default Lock Mode (`backup/scripts/replicate.mjs:351-352`):** `REMOTE_LOCK_MODE` defaults to `'conditional-put-only'` and `REMOTE_S3_PROVIDER` defaults to `'minio'`.
- **Fail-Closed Policy (`backup/scripts/remoteLock.mjs:15-72`):**
  - `s3-if-match` is rejected (`LOCK_UNSUPPORTED_PROVIDER`, `exitCode: 8`) on `minio` or `unknown` providers, and on plaintext/local/MinIO endpoints when `provider='aws-s3'`.
  - `acquireRemoteLock` uses `PutObject(IfNoneMatch: '*')`.
  - `releaseRemoteLock` in `conditional-put-only` mode retains the lock (`{ released: false, retained: true }`) with no unconditional `DeleteObject` or read-then-delete fallback.
- **Image Rebuild Note:** `paperless-backup:latest` was built in M49.1.1 before M49.7/M49.8 changes; the next authorized gate must rebuild `backup` (`docker compose -f docker-compose.staging.yml --env-file .env.m34-staging build backup`) before running live tests.
