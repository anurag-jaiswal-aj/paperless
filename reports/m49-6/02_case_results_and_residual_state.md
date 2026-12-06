# M49.6 — Case Results & Residual State in `paperless-m49-lock-test`

## 1. Complete M49.5 Case Outcomes (Cases 1–8)

| Case | Outcome | Notes |
|---|---|---|
| 1 | **PASS** | `IfNoneMatch: '*'` acquired `_locks/m49-lock-test-1.lock.json` (`etag: "\"7bdfaf15cfe860da12e9f908b41523f6\""`). |
| 2 | **PASS** | Concurrent `owner-b` rejected with `HTTP 412` (`LOCK_CONFLICT`, `exitCode: 8`). |
| 3 | **PASS** | Independent `m49-lock-test-2` acquired (`etag: "\"011ff89911aec9968f16037f94d02ea2\""`). |
| 4 | **PASS** | Owner `owner-a` released `m49-lock-test-1`. |
| 5 | **LIMITATION** | MinIO ignored `IfMatch: "\"00000000000000000000000000000000\""` on `DeleteObject` and deleted `m49-lock-test-1`. |
| 6 & 7 | **CONFOUNDED BY CASE 5** | Because Case 5 unexpectedly deleted `m49-lock-test-1`, `owner-c` re-acquired `m49-lock-test-1` instead of seeing the backdated `2020-01-01` lock. |
| 8 | **PASS** | Single-writer `runReplicate` (`m49-rep-test-1796191375770`) reached `REPLICATION_VERIFIED` (`exitCode: 0`). |

## 2. Residual Objects in `paperless-m49-lock-test` (Read-Only `mc ls --recursive`)

- `_locks/m49-lock-test-1.lock.json` (`102B`)
- `_locks/m49-lock-test-2.lock.json` (`102B`)
- `m49-rep-test-1796191375770/BACKUP_COMPLETE.json` (`166B`)
- `m49-rep-test-1796191375770/manifest.json` (`230B`)
- `m49-rep-test-1796191375770/mongo/paperless/test.bson` (`5B`)
- `m49-rep-test-1796191375770/objects/sample.txt` (`21B`)
