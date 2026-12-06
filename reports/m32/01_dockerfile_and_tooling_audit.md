# M32 — Dockerfile and Tooling Audit

## Scope
- Audited `/Users/anurag/Developer/paperless/backup/Dockerfile`
- Audited `/Users/anurag/Developer/paperless/backup/scripts/backup.mjs`
- Audited `/Users/anurag/Developer/paperless/backup/scripts/restore.mjs`

## Findings

### 1. Base Image & Architecture
- `FROM alpine:3.20` supports both `amd64` (`x86_64`) and `arm64` (`aarch64`).
- `ARG TARGETARCH` defaults to `amd64` and validates `amd64|arm64`.

### 2. `mongodb-tools` Package Availability (DEFECT FOUND)
- `backup/Dockerfile` pinned `ARG MONGODB_TOOLS_VERSION=100.9.4-r0`.
- Checking Alpine 3.20 `community` `APKINDEX.tar.gz` for both `x86_64` and `aarch64` shows:
  - `P:mongodb-tools`
  - `V:100.9.4-r5`
- `100.9.4-r0` is no longer present in the Alpine 3.20 `community` repository, causing `apk add` to fail during image build.
- `mongodb-tools` provides both `mongodump` and `mongorestore`.

### 3. MinIO Client (`mc`) Download & Verification (CRITICAL DEFECT FOUND)
- `backup/Dockerfile` attempts to download `mc.RELEASE.2024-11-21T17-21-54Z` and `.sha256sum` from `https://dl.min.io/client/mc/release/linux-${arch}/archive`.
- Verification against `dl.min.io` for both `linux-amd64` and `linux-arm64` returned **HTTP/2 410 Gone**:
  > `The open-source MinIO Server, MinIO Client (mc) and MinIO KES projects are archived and no longer maintained... These files are no longer served from this site.`
- As a result, `docker build` will fail at the `curl -fsSL` step for `mc`.
- Note: The SHA-256 verification logic itself (`awk '{print $1}' /tmp/mc.sha256sum` + `echo "${expected_sha256}  /usr/local/bin/mc" | sha256sum -c -`) is syntactically valid for BusyBox `sha256sum`.

### 4. Runtime User, Permissions, & Entrypoint
- `nodejs`, `bash`, `curl`, `ca-certificates`, and `tzdata` are installed via `apk`.
- Non-root user `backup` (`10001:10001`) is created and owns `/backup` (`chmod -R 750 /backup`).
- `scripts/` are copied to `/backup/scripts/` with `10001:10001` ownership. Note that `backup.mjs` and `restore.mjs` have `0644` permissions locally, so they must be invoked with `node /backup/scripts/backup.mjs` (or `node /backup/scripts/restore.mjs`).
- `ENTRYPOINT ["/bin/sh", "-c"]` and `CMD ["trap 'exit 0' TERM INT; sleep infinity & wait"]` properly keep the container idle while handling `SIGTERM`/`SIGINT`.

### 5. External Executable Invocations in Scripts
- `backup/scripts/backup.mjs:234` -> `mongodump` (provided by `mongodb-tools`)
- `backup/scripts/backup.mjs:244` -> `mc` (**BROKEN** due to `dl.min.io` 410 Gone)
- `backup/scripts/restore.mjs:208` -> `mongorestore` (provided by `mongodb-tools`)
- `backup/scripts/restore.mjs:218` -> `mc` (**BROKEN** due to `dl.min.io` 410 Gone)
