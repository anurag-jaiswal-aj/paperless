# M49.4 — Bucket Verification & Isolation

## 1. Post-Creation Verification (`mc stat` & `mc ls`)

- **Command:**
  ```bash
  docker compose -f docker-compose.staging.yml --env-file .env.m34-staging run --rm --no-deps --entrypoint sh backup -c 'mc --config-dir /tmp/mc-verify alias set stg "$S3_ENDPOINT" "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null && mc --config-dir /tmp/mc-verify stat stg/paperless-m49-lock-test && echo "---OBJECTS---" && mc --config-dir /tmp/mc-verify ls stg/paperless-m49-lock-test'
  ```
- **Exit Code:** `0`
- **Result:**
  - `Name: paperless-m49-lock-test`
  - `Total size: 0 B`
  - `Objects count: 0`
  - `Versions count: 0`
- **MinIO Health:** `paperless-minio-1` `Status=running Health=healthy` (before and after).
- **Isolation:** No other services (`mongo`, `server`, `client`) were started; no existing volumes or buckets were modified.
