# M60.6.2 — M48 Alias Contract Comparison

- `MC_HOST_paperless` is the local source MinIO alias used by `backup.mjs` (`MINIO_ALIAS=paperless`).
- `MC_HOST_remoteminio` is the remote replication destination alias used by `replicate.mjs`.
- They must remain separate so local backups never route to a remote replication target.
