# M60.6.0 — MinIO Backup Readiness

- Target bucket: `paperless-staging`.
- `backup.mjs` mirrors `paperless-staging` into `objects/` and hashes all artifacts in `manifest.json`.
- Gate 4 does **not** touch any remote replication destination (`replicate.mjs` is separate).
- **Retained Limitation**: M60.3 MinIO container recreation cause unknown; object-level integrity will be exercised during `backup.mjs` mirror/hash.
