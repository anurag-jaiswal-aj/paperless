# M60.3.1 — MinIO Recreation Forensic Audit

- **Container ID Change**: `004b995334284353d7d578bfce58e590ab0b61dbce576199170c7b273c635497` -> `199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f`.
- **Limitation**: Original container metadata is no longer present after replacement, so its exact prior Compose config hash cannot be inspected.
- **Volume Retention**: `docker inspect` confirms `paperless-minio-1` mounts named volume `paperless_minio_data` at `/data` (`rw`), and all pre-existing named volumes (`paperless_minio_data`, `paperless_staging_minio_data`, etc.) are intact.
- **Health**: `paperless-minio-1` is `Up 6 minutes (healthy)` with no evidence of volume replacement or data loss.
