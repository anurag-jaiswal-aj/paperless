# M48.1 — Remote Configuration Contract Verification & Closure

**Verdict:** **PASS WITH LIMITATIONS**  
**Scope:** Audit and close the alias/host consistency contract across `docker-compose.yml`, `docker-compose.staging.yml`, `backup/scripts/remoteLock.mjs`, and `backup/scripts/replicate.mjs`.

---

## 1. Confirmed Implementation Behavior

1. **Alias Consistency (`REMOTE_MINIO_ALIAS` vs `MC_HOST_remoteminio`):**
   - Updated [docker-compose.yml](file:///Users/anurag/Developer/paperless/docker-compose.yml) and [docker-compose.staging.yml](file:///Users/anurag/Developer/paperless/docker-compose.staging.yml) to use `REMOTE_MINIO_ALIAS=${REMOTE_MINIO_ALIAS:+remoteminio}`.
   - When `REMOTE_MINIO_ALIAS` is unset/empty, it evaluates to empty (remote replication disabled). When set, it normalizes to `remoteminio` to match `MC_HOST_remoteminio=${MC_HOST_remoteminio:-}`.
2. **Region Propagation (`REMOTE_S3_REGION`):**
   - `replicate.mjs` passes `region: env.REMOTE_S3_REGION || 'us-east-1'` to `createS3ClientFromMcHost`, which normalizes `region` and defaults to `'us-east-1'`.
3. **Local Backup Independence:**
   - `backup/scripts/backup.mjs` has zero references to `REMOTE_MINIO_*`, `REMOTE_S3_REGION`, or `remoteLock.mjs`.

---

## 2. Unverified Provider Behavior & Remaining Limitations

- Live MinIO `PutObject` (`If-None-Match: *`) and `DeleteObject` (`If-Match`) behavior remains unverified offline (unit tests use mocked S3 clients).
