# M49.7 — Safe Lock Implementation

## 1. Modified Files

- [backup/scripts/remoteLock.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/remoteLock.mjs): Added `REMOTE_LOCK_MODES` (`'s3-if-match'`, `'conditional-put-only'`) and `resolveRemoteLockPolicy({ lockMode, provider })`; enforced fail-closed policy in `acquireRemoteLock` and `releaseRemoteLock`.
- [backup/scripts/replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs): Wired `env.REMOTE_LOCK_MODE || REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY` and `env.REMOTE_S3_PROVIDER || 'minio'` into `acquireRemoteLock` and `releaseRemoteLock`.
- [server/src/services/replicateTooling.test.js](file:///Users/anurag/Developer/paperless/server/src/services/replicateTooling.test.js): Added tests for unsupported provider/lockMode fail-closed behavior, rejection of `s3-if-match` on `minio`, `conditional-put-only` lock retention without `deleteObject`, and absence of `getObject`/`headObject` read-then-delete fallback.
