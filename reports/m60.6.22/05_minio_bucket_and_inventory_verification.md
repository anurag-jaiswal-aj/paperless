# M60.6.22 — MinIO Bucket and Inventory Verification

- **Bucket**: `paperless-staging`
- **Command**: `mc ls --recursive --json paperless/paperless-staging` (via in-memory `MC_HOST_paperless`)
- **Exit code**: `0` (`object_count: 0`, `total_bytes: 0`).
