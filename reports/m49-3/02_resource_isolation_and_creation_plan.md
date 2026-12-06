# M49.3 — Resource Isolation & Proposed Bucket Creation Plan

## 1. Isolation Guarantees

- **Dedicated Test Bucket:** `paperless-m49-lock-test`
- **Ordinary Staging Bucket (Untouched):** `paperless-staging`
- **Synthetic IDs:** `m49-lock-test-1`, `m49-lock-test-2`, `m49-rep-test-<timestamp>`

## 2. Proposed Creation Operation (Awaiting Authorization)

```bash
docker compose -f docker-compose.staging.yml --env-file .env.m34-staging run --rm --no-deps --entrypoint sh backup -c 'mc --config-dir /tmp/mc-g3 alias set stg "$S3_ENDPOINT" "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null && mc --config-dir /tmp/mc-g3 mb stg/paperless-m49-lock-test'
```

- **Resource Impact:** Creates only `paperless-m49-lock-test` on staging `minio` (`paperless_staging_minio_data`).
- **Expected Result:** Bucket created; `paperless-staging` and all existing volumes/objects remain untouched.
