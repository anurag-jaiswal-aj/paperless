# M49 — MinIO Conditional Lock Compatibility: Staging Readiness & Execution Plan

**Status:** **READ-ONLY PLANNING ONLY** — No Docker, MongoDB, MinIO, S3, backup, restore, or replication operations have been executed.  
**Objective:** Prepare a controlled staging validation of the M47 distributed replication lock (`PutObject` `IfNoneMatch: '*'`, `DeleteObject` `IfMatch`) against the actual staging MinIO implementation.

---

## 1. Provider & SDK Compatibility Summary

- **Staging MinIO Image (`docker-compose.staging.yml`):** `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`
  - Service: `minio` on port `9000` (S3 API) / `9001` (console), network `staging-backend-network`.
  - Default staging bucket: `paperless-staging` (do **not** use for M49 tests).
- **Backup Runtime SDK (`backup/package-lock.json`):** `@aws-sdk/client-s3` `3.1183.0` (`PutObjectCommand` with `IfNoneMatch: '*'`, `DeleteObjectCommand` with `IfMatch: lock.etag`).
- **Critical Unverified Behavior:** MinIO's actual handling of `If-None-Match: *` on `PutObject` and `If-Match` on `DeleteObject` is **not** established by AWS SDK types or mocked tests. Specifically, if MinIO ignores `If-Match` on `DeleteObject`, `releaseRemoteLock` could delete another owner's lock. Live staging testing is required to establish this.

---

## 2. Isolated Test Namespace

- **Dedicated Test Bucket:** `paperless-m49-lock-test` (created specifically for M49; never touch `paperless-staging` or production buckets).
- **Synthetic Backup IDs:**
  - Lock tests: `m49-lock-test-1`, `m49-lock-test-2` (lock keys: `_locks/m49-lock-test-1.lock.json`, `_locks/m49-lock-test-2.lock.json`).
  - Replication test: `m49-rep-test-<timestamp>` from `/tmp/m49-rep-test-<timestamp>` containing `manifest.json`, `BACKUP_COMPLETE.json`, and `objects/sample.txt`.
- **Lock Metadata (non-secret):** `{ version: 1, backupId, ownerId, acquiredAt }`.

---

## 3. Ordered Execution Plan (Requires Explicit Approval)

| Step | Action / Command | Resource Affected | Mutates? | Expected Outcome & Verification |
|---|---|---|---|---|
| 1 | `docker compose -f docker-compose.staging.yml config --quiet` | None (local parse) | No | Exits `0`; validates staging Compose syntax without printing secrets. |
| 2 | `docker compose -f docker-compose.staging.yml build backup` | Local `paperless-backup:latest` image | Yes (image) | Builds backup image with `/backup/node_modules/@aws-sdk/client-s3`. |
| 3 | `docker compose -f docker-compose.staging.yml up -d minio minio-init` | Staging `minio` container & network | Yes (containers) | Starts `minio` on `staging-backend-network` without touching app/MongoDB. |
| 4 | `mc mb remoteminio/paperless-m49-lock-test` (inside `backup` container) | `paperless-m49-lock-test` bucket | Yes (bucket) | Creates isolated test bucket. |
| 5 | Run M49 Cases 1–7 (`acquireRemoteLock` / `releaseRemoteLock` via `node -e` in `backup` container) | `_locks/m49-lock-test-{1,2}.lock.json` | Yes (test objects) | Verifies: (1) first acquire succeeds + returns ETag, (2) second concurrent acquire fails `412` (`LOCK_CONFLICT`), (3) independent `backupId` succeeds, (4) owner release succeeds, (5) non-owner `If-Match` mismatch fails `412` (`LOCK_RELEASE_CONFLICT`) and object remains, (6) interrupted process fails closed, (7) backdated `2020-01-01` lock is not bypassed. |
| 6 | Run M49 Case 8 (`replicate.mjs --backup-dir=/tmp/m49-rep-test-<ts> --remote-alias=remoteminio --remote-bucket=paperless-m49-lock-test`) | `paperless-m49-lock-test/m49-rep-test-<ts>/` | Yes (test objects) | Exits `0` (`REPLICATION_VERIFIED`), M45 streaming & M46 namespace checks pass, and lock is released. |
| 7 | Cleanup test-created objects & bucket (`mc rm --recursive --force ...` + `mc rb remoteminio/paperless-m49-lock-test` + `rm -rf /tmp/m49-rep-test-<ts>`) | Test objects & test bucket only | Yes (deletes test data) | `paperless-m49-lock-test` removed; `paperless-staging` and existing volumes untouched. |

---

## 4. Safety & Recovery Rules

- **Never** run `docker compose down -v`.
- **Never** delete or overwrite `paperless-staging` or any existing backup prefix.
- **Never** bypass an existing lock based on age.
- **Stop immediately** on unexpected destination conflicts or if Case 5 reveals MinIO ignores `If-Match` on `DeleteObject` (record as a provider limitation).
- **Abandoned lock recovery:** Inspect `_locks/<backupId>.lock.json` (`mc cat`), confirm no test process is active, and remove only that specific test lock object.
