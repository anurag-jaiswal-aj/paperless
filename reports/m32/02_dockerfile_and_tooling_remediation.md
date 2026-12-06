# M32 — Dockerfile and Tooling Remediation

## Applied Fix
1. **Updated `MONGODB_TOOLS_VERSION` in `backup/Dockerfile`**:
   - Changed `ARG MONGODB_TOOLS_VERSION=100.9.4-r0` to `ARG MONGODB_TOOLS_VERSION=100.9.4-r5` to match the version currently published in Alpine 3.20 `community` for `x86_64` and `aarch64`.

## Open Defect Requiring Architectural Decision
2. **MinIO Client (`mc`) `dl.min.io` 410 Gone**:
   - `https://dl.min.io/client/mc/release/...` returns `410 Gone` for all releases because MinIO archived open-source `mc` binary distribution.
   - **Recommended Remediation Options** (choose one before next image build):
     1. **Host pinned `mc` binary in internal artifact registry / S3** and update `base_url` in `backup/Dockerfile` with its SHA-256 checksum.
     2. **Build `mc` from source** in a multi-stage `golang:alpine` builder stage from the pinned `minio/mc` tag, then `COPY --from=builder` into `/usr/local/bin/mc`.
     3. **Migrate to `rclone` or `aws-cli`** in `backup.mjs` / `restore.mjs` and install via `apk add --no-cache rclone`.
