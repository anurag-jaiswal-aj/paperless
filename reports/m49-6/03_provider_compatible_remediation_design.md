# M49.6 — Provider-Compatible Remediation Design

## 1. Evaluated Options

| Option | Atomicity & Safety | Verdict |
|---|---|---|
| **A. Unconditional `DeleteObject` / Read-then-Delete** | **UNSAFE** — TOCTOU race between `HeadObject`/`GetObject` and `DeleteObject` can delete another owner's lock. | **REJECTED** |
| **B. Conditional `PutObject` Tombstone (`IfMatch` on `PutObject`)** | MinIO's `PutObject` `If-Match` support is unverified; even if supported, leaving tombstones requires GC. | **UNVERIFIED** |
| **C. Capability-Gated / Fail-Closed Locking + MongoDB/Coordinator Lease** | Keep `PutObject` `IfNoneMatch: '*'` for single-writer fencing, **or** use an external atomic coordinator (e.g., MongoDB `findOneAndUpdate` / `BackupLease` with fencing token) for mutual exclusion + ownership-safe release, **and** explicitly disable/fail-closed `DeleteObject.IfMatch` on providers that do not enforce it. | **RECOMMENDED** |

## 2. Recommended Remediation Architecture

1. **Do not rely on `DeleteObject.IfMatch` on MinIO:** Document that MinIO does not enforce `DeleteObject.IfMatch`, so `releaseRemoteLock` cannot safely guarantee ownership-preserving deletion on MinIO.
2. **Short-term fail-closed safeguard:** Require explicit opt-in or provider-capability flag (e.g. `REMOTE_LOCK_MODE=conditional-put-only` vs `s3-if-match`), and never claim ownership-safe `DeleteObject` on MinIO.
3. **Long-term atomic lock:** Use MongoDB `BackupLease` (already present in `server/src/models/backupLease.js`) or an S3 provider with verified `DeleteObject.IfMatch` enforcement (e.g., AWS S3) for full atomic acquire + ownership-safe release.
