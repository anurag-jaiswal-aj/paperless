# M48 — Backup Runtime SDK Integration & Remote Replication Configuration

**Verdict:** **PASS WITH LIMITATIONS**  
**Scope:** Package `@aws-sdk/client-s3` in `backup/`, wire `createS3ClientFromMcHost` in `backup/scripts/remoteLock.mjs` & `replicate.mjs`, and add optional remote replication environment variables to `docker-compose.yml` and `docker-compose.staging.yml`.

---

## 1. SDK Dependency & Backup Runtime Packaging

- Created [backup/package.json](file:///Users/anurag/Developer/paperless/backup/package.json) (`"type": "module"`, `"@aws-sdk/client-s3": "^3.1146.0"`) and generated `backup/package-lock.json` (`3.1183.0` locked, 0 vulnerabilities).
- Updated [backup/Dockerfile](file:///Users/anurag/Developer/paperless/backup/Dockerfile) to install `npm`, copy `package.json` and `package-lock.json` into `/backup/`, and run `npm ci --omit=dev` as `10001:10001` so `/backup/node_modules/@aws-sdk/client-s3` is resolved independently of `server/node_modules`.

---

## 2. Remote Configuration Contract & S3 Client Wiring

- Added `createS3ClientFromMcHost({ mcHost, region = 'us-east-1' })` in [remoteLock.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/remoteLock.mjs) and wired it into [replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs).
- `MC_HOST_<remoteAlias>` serves as the single source of truth for both `mc` CLI and `@aws-sdk/client-s3` (`endpoint`, `region`, `forcePathStyle: true`, `credentials`).
- Missing, malformed, non-`http(s)`, or credential-less URLs fail closed with `LOCK_CONFIG_INVALID` without echoing secrets.

---

## 3. Docker Compose Wiring

- Updated `backup.environment` in [docker-compose.yml](file:///Users/anurag/Developer/paperless/docker-compose.yml) and [docker-compose.staging.yml](file:///Users/anurag/Developer/paperless/docker-compose.staging.yml) with optional empty-default variables:
  - `REMOTE_MINIO_ALIAS=${REMOTE_MINIO_ALIAS:-}`
  - `REMOTE_MINIO_BUCKET=${REMOTE_MINIO_BUCKET:-}`
  - `REMOTE_S3_REGION=${REMOTE_S3_REGION:-us-east-1}`
  - `MC_HOST_remoteminio=${MC_HOST_remoteminio:-}`
- Ordinary local backups remain completely unaffected when remote replication is unconfigured.

---

## 4. Remaining Provider Compatibility Limitations

- Live MinIO `PutObject` (`If-None-Match: *`) and `DeleteObject` (`If-Match`) behavior remains unverified offline and requires controlled staging validation.
