# M49.5 — Gate 4: Live MinIO Conditional Lock Execution

**Status:** **PASS WITH LIMITATIONS**  
**Target:** Staging MinIO (`cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`), bucket `paperless-m49-lock-test`, SDK `@aws-sdk/client-s3` `3.1183.0`.

## 1. Execution Summary

- **Preconditions:** `paperless-minio-1` `running`/`healthy`; `@aws-sdk/client-s3` `3.1183.0` verified in `paperless-backup:latest`.
- **Cases 1–4 (`acquireRemoteLock` / `releaseRemoteLock`):** **PASS** — `IfNoneMatch: '*'` acquired `_locks/m49-lock-test-1.lock.json` (`etag: "\"7bdfaf15cfe860da12e9f908b41523f6\""`), rejected concurrent `owner-b` with `HTTP 412` (`LOCK_CONFLICT`, `exitCode: 8`), acquired `m49-lock-test-2` independently (`etag: "\"011ff89911aec9968f16037f94d02ea2\""`), and released `m49-lock-test-1`.
- **Case 5 (`DeleteObject` `IfMatch` mismatch):** **PROVIDER LIMITATION CONFIRMED** — Staging MinIO **ignored** `IfMatch: "\"00000000000000000000000000000000\""` on `DeleteObject` and deleted `_locks/m49-lock-test-1.lock.json`.
- **Case 8 (Synthetic `runReplicate` end-to-end):** **PASS** — `m49-rep-test-1796191375770` reached `REPLICATION_VERIFIED` (`exitCode: 0`, `manifestSha256: 8d8bcc8c58f1584675582183ad54c74b6fe1a03d6388c75981ba26a7e0e89617`), validating M45 binary-safe streaming, M46 namespace integrity, and M47 lock acquire/release.
