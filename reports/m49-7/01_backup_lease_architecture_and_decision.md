# M49.7 — BackupLease Architecture & Decision

## 1. Architecture Decision

- **`BackupLease` (`server/src/models/backupLease.js`) is NOT suitable for `backup/scripts/replicate.mjs`:**
  - `BackupLease` is a Mongoose singleton (`_id: 'singleton'`, collection `backup_leases`) designed for server-side quiescence coordination, whereas `backup/` has no `mongoose` or `mongodb` dependency (`backup/package.json` only has `@aws-sdk/client-s3`) and `replicate.mjs` requires per-`backupId` remote destination locking (`_locks/${backupId}.lock.json`).
- **Selected Strategy (Fail-Closed Provider-Capability Gate):**
  - Implemented `resolveRemoteLockPolicy({ lockMode, provider })` in [remoteLock.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/remoteLock.mjs) and wired it into [replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs).
  - `REMOTE_LOCK_MODE` defaults to `'conditional-put-only'` and `REMOTE_S3_PROVIDER` defaults to `'minio'`.
  - `'s3-if-match'` is **rejected** (`LOCK_UNSUPPORTED_PROVIDER`, `exitCode: 8`) on `'minio'` or `'unknown'` providers.
  - `'conditional-put-only'` acquires atomically with `PutObject(IfNoneMatch: '*')` and **retains** the lock on release (`deleteObject` is never called unconditionally; no read-then-delete fallback exists).
