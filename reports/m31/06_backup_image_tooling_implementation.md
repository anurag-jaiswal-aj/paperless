# Backup Image Tooling Implementation (M31)

## Changes Applied
Updated [backup/Dockerfile](file:///Users/anurag/Developer/paperless/backup/Dockerfile) (`FROM alpine:3.20`):

1. **MongoDB Database Tools (`mongodump`, `mongorestore`)**:
   - Added `ARG MONGODB_TOOLS_VERSION=100.9.4-r0` and installed `"mongodb-tools=${MONGODB_TOOLS_VERSION}"` via `apk add --no-cache` (which verifies Alpine package signatures).
2. **MinIO Client (`mc`)**:
   - Added `ARG TARGETARCH` and `ARG MC_VERSION=RELEASE.2024-11-21T17-21-54Z` (supporting `amd64` and `arm64`).
   - Downloaded `mc.${MC_VERSION}` and `mc.${MC_VERSION}.sha256sum` from `https://dl.min.io/client/mc/release/linux-${arch}/archive`.
   - Verified the binary with `sha256sum -c -` and installed it to `/usr/local/bin/mc` with mode `0755`, making it accessible in `PATH` to `USER 10001:10001`.
3. **Preserved Container Contract**:
   - Kept `USER 10001:10001`, `WORKDIR /backup`, `ENTRYPOINT ["/bin/sh", "-c"]`, and `CMD ["trap 'exit 0' TERM INT; sleep infinity & wait"]` unchanged.

## Verification Status
- Docker image build and container runtime execution (including real backups/restores) were **not executed** in M31.
