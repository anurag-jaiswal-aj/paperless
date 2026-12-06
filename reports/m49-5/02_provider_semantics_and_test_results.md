# M49.5 — Provider Semantics & Test Results

| Test Case | Expected | Actual Staging MinIO Behavior | Verdict |
|---|---|---|---|
| 1. First acquisition (`IfNoneMatch: '*'`) | Succeeds + ETag | Succeeded (`etag: "\"7bdfaf15cfe860da12e9f908b41523f6\""`) | **PASS** |
| 2. Concurrent acquisition (`IfNoneMatch: '*'`) | `HTTP 412` `LOCK_CONFLICT` (`8`) | `HTTP 412` `LOCK_CONFLICT` (`exitCode: 8`) | **PASS** |
| 3. Independent `backupId` (`m49-lock-test-2`) | Succeeds + ETag | Succeeded (`etag: "\"011ff89911aec9968f16037f94d02ea2\""`) | **PASS** |
| 4. Owner release (`IfMatch: lock.etag`) | Succeeds | Succeeded | **PASS** |
| 5. Non-owner `IfMatch` mismatch on `DeleteObject` | `HTTP 412` `LOCK_RELEASE_CONFLICT` | **MinIO ignored `If-Match` and deleted the lock** | **LIMITATION** |
| 8. Synthetic `runReplicate` (`m49-rep-test-*`) | `REPLICATION_VERIFIED` (`0`) | `REPLICATION_VERIFIED` (`exitCode: 0`) | **PASS** |

**Key Takeaway:** Staging MinIO enforces `PutObject` `If-None-Match: *` (`412` on conflict) for atomic lock acquisition, but **does not** enforce `DeleteObject` `If-Match` for conditional lock release.
