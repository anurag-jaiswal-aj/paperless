# M49.10 — Live MinIO Lock Validation Results

**Status:** **PASS**  
**Target:** Staging MinIO (`paperless-minio-1`), bucket `paperless-m49-lock-test`, rebuilt `paperless-backup:latest` (`sha256:0ca541b99e768672e3946101085b0afe682...`, `@aws-sdk/client-s3` `3.1183.0`).

## 1. Execution & Test Results

| Test | Identifier / Key | Expected | Actual Live MinIO Result | Verdict |
|---|---|---|---|---|
| Rebuild `backup` | `paperless-backup:latest` | Exit `0`, SDK `3.1183.0` | Exit `0`, `sdkVersion: 3.1183.0`, `conditional-put-only` | **PASS** |
| Initial + Competing + Retain | `m49-9-lock-1` (`_locks/m49-9-lock-1.lock.json`) | Acquire + `412` + retain | `etag: "\"49b98998e42eba7f332cbc0828a16180\""`, `HTTP 412` (`8`), `{ released: false, retained: true }` | **PASS** |
| Independent `backupId` | `m49-9-lock-2` (`_locks/m49-9-lock-2.lock.json`) | Acquire independently | `etag: "\"3521b0dfba101a8019756be4da603755\""` | **PASS** |
| Interrupted worker | `m49-9-interrupted-1` | Fail closed `412` (`8`) | `HTTP 412` `LOCK_CONFLICT` (`exitCode: 8`) | **PASS** |
| Backdated abandoned lock | `m49-9-abandoned-1` (`2020-01-01`) | Fail closed `412` (`8`) | `HTTP 412` `LOCK_CONFLICT` (`exitCode: 8`) | **PASS** |
| Synthetic replication + retry | `m49-9-rep-1796194073897` | `REPLICATION_VERIFIED` (`0`) then `LOCK_CONFLICT` (`8`) | First: `REPLICATION_VERIFIED` (`exitCode: 0`); Retry: `exitCode: 8` (`LOCK_CONFLICT`) | **PASS** |

- **No cleanup or deletion performed:** All M49.5 and M49.10 objects remain in `paperless-m49-lock-test`.
