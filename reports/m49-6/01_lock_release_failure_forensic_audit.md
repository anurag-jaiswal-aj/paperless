# M49.6 — Forensic Audit: Unsafe MinIO `DeleteObject.IfMatch` Lock Release

## 1. Root Cause & Provider Evidence

- **SDK & Image:** `@aws-sdk/client-s3` `3.1183.0` (`backup/package-lock.json`) against staging MinIO `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`.
- **Proven Provider Behavior:**
  - `PutObject` with `IfNoneMatch: '*'` **IS** enforced by staging MinIO (Cases 1–2 returned `HTTP 412` `LOCK_CONFLICT` on concurrent acquisition).
  - `DeleteObject` with `IfMatch: lock.etag` **IS IGNORED** by staging MinIO: in Case 5, `releaseRemoteLock` (`backup/scripts/remoteLock.mjs:190-194`) sent `IfMatch: "\"00000000000000000000000000000000\""` and MinIO returned `204` and deleted `_locks/m49-lock-test-1.lock.json` instead of returning `HTTP 412`.

## 2. Implementation Impact (`remoteLock.mjs` & `replicate.mjs`)

- `acquireRemoteLock` (`replicate.mjs:358-362`) and `releaseRemoteLock` (`replicate.mjs:487-491`, in `finally`) are the only callers.
- `releaseRemoteLock` assumes the S3 server enforces `IfMatch: lock.etag`. Because MinIO ignores `IfMatch`, a stalled Owner A whose lock was manually cleared or replaced by Owner B will **unconditionally delete Owner B's active lock** in `finally`, breaking mutual exclusion.
- **Why Case 8 Coexisted:** Case 8 (`runReplicate` -> `REPLICATION_VERIFIED`) was a single-writer run with no concurrent contender, so `finally` deleted its own uncontested lock.
