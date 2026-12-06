# M49.8 — Operational Documentation

- **`conditional-put-only` (default for MinIO):** Acquires `_locks/${backupId}.lock.json` atomically with `PutObject(IfNoneMatch: '*')` and retains the lock on release because MinIO ignores `DeleteObject.IfMatch`.
- **`s3-if-match` (AWS S3 only):** Requires `REMOTE_S3_PROVIDER=aws-s3` and an HTTPS non-local/non-MinIO endpoint; uses `DeleteObject(IfMatch: lock.etag)`.
- **Retry & Operator Recovery:** A retry on the same `backupId` under `conditional-put-only` fails closed with `LOCK_CONFLICT` (`8`). Operators must confirm no replication process is active for `backupId`, inspect `_locks/${backupId}.lock.json`, and manually remove it only after confirming the prior owner is dead. Automatic age-based lock deletion is deliberately unsupported.
