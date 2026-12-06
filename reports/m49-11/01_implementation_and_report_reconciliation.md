# M49.11 — Implementation & Report Reconciliation

- **Reconciled Implementation (`backup/scripts/remoteLock.mjs`, `backup/scripts/replicate.mjs`):**
  - MinIO defaults to `REMOTE_LOCK_MODE='conditional-put-only'` and `REMOTE_S3_PROVIDER='minio'`.
  - Lock acquisition uses `PutObject(IfNoneMatch: '*')`; lock release retains `_locks/${backupId}.lock.json` (`{ released: false, retained: true }`) with no unconditional `DeleteObject` or read-then-delete fallback.
  - Same-ID retry fails closed with `LOCK_CONFLICT` (`exitCode: 8`).
- **Reconciliation with M49.10 Reports:** Every lock and replication outcome reported in M49.10 matches the live objects, ETags, and hashes observed in `paperless-m49-lock-test`.
