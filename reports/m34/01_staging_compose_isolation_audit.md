# M34 Staging Compose Isolation Audit

## 1. Required Services for Isolated Staging Stack
Both `docker-compose.yml` and `docker-compose.staging.yml` define the same 6 services:
- `mongo` (primary database, replica set `rs0`)
- `minio` (S3-compatible object storage)
- `minio-init` (one-shot bucket initialization)
- `server` (Node.js/Express API)
- `client` (Nginx frontend)
- `backup` (DR & backup worker)

## 2. Configured Images & Versions
- `mongo`: `mongo:7.0`
- `minio` & `minio-init`: `cgr.dev/chainguard/minio:latest`
- `server` & `client`: Built from `./server` and `./client`
- `backup`: Built from `./backup` (`alpine:3.20`, `mongodb-tools=100.9.4-r5`, `minio-client=0.20240524.090849-r2`)

## 3. Collision Analysis & Gaps
- **Host Port Collision**: `docker-compose.staging.yml` binds `client` to `127.0.0.1:${STAGING_PORT:-8080}:80`, colliding with `docker-compose.yml` (`${HOST_BIND:-127.0.0.1}:${PORT:-8080}:80`) unless `STAGING_PORT` is overridden.
- **Container Name Collision**: `docker-compose.staging.yml` hardcodes `container_name: paperless-server-staging` on `server`.
- **`backup` Service Env Gap in `docker-compose.staging.yml`**: `MC_CONFIG_DIR=/tmp/mc-config`, `BACKUP_DIR=/backup/spool`, and `API_BASE_URL=http://server:5000` are present in `docker-compose.yml` but **missing** in `docker-compose.staging.yml`.
- **`.env` Auto-Loading Risk**: If a production `.env` exists in the repo root, Docker Compose auto-loads it unless `--env-file <staging.env>` is explicitly passed.
