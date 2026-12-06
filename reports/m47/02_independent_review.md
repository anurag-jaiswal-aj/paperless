# M47 Independent Review — S3-Compatible Atomic Remote Replication Locking

**Reviewer:** Agent D (Independent Reviewer)  
**Verdict:** **PASS WITH LIMITATIONS**  
**Scope:** Independent read-only review of [remoteLock.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/remoteLock.mjs), [replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs), and [replicateTooling.test.js](file:///Users/anurag/Developer/paperless/server/src/services/replicateTooling.test.js).

---

## Verification Results

1. **Atomic conditional creation:** **PASS** — `acquireRemoteLock` (`remoteLock.mjs:71-77`) uses `IfNoneMatch: '*'` with no check-then-create fallback.
2. **Lock contention exit code:** **PASS** — `412` / `PreconditionFailed` maps to `LOCK_CONFLICT` (`exitCode: 8`), distinct from `6` and `7`.
3. **Independent lock keys & unsafe `backupId`s:** **PASS** — `deriveLockKey` (`remoteLock.mjs:17-37`) maps to `_locks/${backupId}.lock.json` and rejects unsafe `backupId`s.
4. **Ownership-safe conditional release:** **PASS** — `releaseRemoteLock` (`remoteLock.mjs:121-161`) uses `IfMatch: lock.etag` in `finally` only when `acquiredLock` is set, and surfaces release failures.
5. **Abandoned locks:** **PASS** — No age/TTL bypass or auto-deletion exists.
6. **Ordering:** **PASS** — `acquireRemoteLock` (`replicate.mjs:350-360`) executes before any `mc cat` / `mc cp` calls.
7. **M45/M46 & secret redaction:** **PASS** — `streamAndHashCommand`, `verifyRemoteNamespace`, and `redactSecrets` remain intact.
8. **Test coverage:** **PASS** — `replicateTooling.test.js` (16/16 passed) covers concurrent `Promise.allSettled` acquisition, independent `backupId`s, ETag mismatch release conflict, abandoned locks, and release on replication failure.
9. **Live provider limitation:** **PASS WITH LIMITATIONS** — Verified against `createMockS3Client()` only; live MinIO `If-None-Match` / `If-Match` behavior requires controlled staging validation.
