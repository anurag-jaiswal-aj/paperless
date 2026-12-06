# M47 — S3-Compatible Atomic Remote Replication Locking

**Verdict:** **PASS WITH LIMITATIONS**  
**Scope:** Implement S3-compatible atomic destination locking in `backup/scripts/remoteLock.mjs` and integrate it into `backup/scripts/replicate.mjs`.

---

## 1. SDK & Provider Capability Evidence

- **Installed SDK (`server/package.json`):** `@aws-sdk/client-s3` `3.1146.0` exposes `PutObjectRequest.IfNoneMatch` and `DeleteObjectRequest.IfMatch`.
- **`backup/` Runtime:** `backup/` has no `package.json` or `node_modules` (`backup/Dockerfile` installs `nodejs` and `minio-client` only). `remoteLock.mjs` accepts an injectable `s3Client` interface (`putObject`, `deleteObject`) so `replicate.mjs` remains zero-dependency for offline/unit execution while supporting `@aws-sdk/client-s3` in deployment.
- **Provider Limitation:** MinIO supports `PutObject` with `If-None-Match: *`, whereas `DeleteObject` with `If-Match` is historically ignored/unsupported on MinIO. Neither conditional header was tested against a live MinIO server in this offline milestone.

---

## 2. Atomic Acquisition, Ownership & Release Semantics

- **Lock Key (`deriveLockKey`):** `_locks/${backupId}.lock.json` (bucket-level `_locks/` prefix, isolated from `${remotePrefix}/` namespace verification). Rejects empty, non-string, `/`, `\`, `..`, `.`, and untrimmed `backupId`s.
- **Atomic Acquisition (`acquireRemoteLock`):** Calls `s3Client.putObject({ Bucket, Key, Body, ContentType: 'application/json', IfNoneMatch: '*' })` with non-secret metadata (`version`, `backupId`, `ownerId`, `acquiredAt`). `412 PreconditionFailed` maps to `LOCK_CONFLICT` (`exitCode: 8`), distinct from `DESTINATION_CONFLICT` (`6`) and `VERIFICATION_FAILED` (`7`).
- **Ownership-Safe Release (`releaseRemoteLock`):** Calls `s3Client.deleteObject({ Bucket, Key, IfMatch: lock.etag })` in `finally` only when `acquiredLock` is set. Release failures are surfaced (rethrown when `!mainError`, logged when `mainError` is present).

---

## 3. Abandoned Lock Recovery Policy

- Abandoned locks are **never** automatically deleted or bypassed based on age/TTL.
- Any existing lock causes `LOCK_CONFLICT` (`8`) and fails closed.
- **Operator recovery:** Confirm no replication process is active for `backupId`, inspect `_locks/${backupId}.lock.json` (`ownerId`, `acquiredAt`), and manually remove the lock object only after confirming the prior owner is dead.
