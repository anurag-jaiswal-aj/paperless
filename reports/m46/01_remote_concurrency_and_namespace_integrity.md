# M46 — Remote Destination Concurrency & Namespace Integrity

**Verdict:** **PASS WITH LIMITATIONS**  
**Scope:** Strengthen `backup/scripts/replicate.mjs` with strict expected-object inventory validation and complete remote namespace enumeration (`mc ls --recursive --json`), while honestly documenting the `mc` CLI atomic-locking limitation.

---

## 1. Remote Concurrency & Locking Assessment

- **Architectural Limitation (`mc` CLI):** Standard `mc cp` / `mc pipe` does not expose S3 conditional-create headers (`If-None-Match: *` or `If-Match`). Because `backup/` has no `package.json` or `@aws-sdk/client-s3` runtime dependency, a genuinely atomic remote lock cannot be established through `mc`.
- **No Fake Lock Invented:** Per M46 safety rules, no non-atomic `mc ls` + `mc cp` check-then-write lock was implemented.
- **Existing Conflict Protection Preserved:** Pre-upload `mc cat .../BACKUP_COMPLETE.json` still detects differing `manifestSha256` and fails closed with `DESTINATION_CONFLICT` (`6`).
- **Follow-Up:** Atomic remote locking (`PutObjectCommand` with `IfNoneMatch: '*'`) is deferred to a dedicated S3 SDK migration milestone.

---

## 2. Remote Namespace Integrity Implementation

Added `validateAndBuildExpectedInventory` and `verifyRemoteNamespace` to [replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs):

1. **Strict Expected-Object Inventory (`validateAndBuildExpectedInventory`):**
   - Rejects non-array `files`, empty/non-string paths, absolute paths (`/` or `C:\`), trailing slashes, empty/`.`/`..` segments, reserved metadata collisions (`manifest.json`, `BACKUP_COMPLETE.json`), paths outside `mongo/` or `objects/`, and duplicate normalized paths.
   - Builds `expectedObjects = new Set(['manifest.json', 'BACKUP_COMPLETE.json', ...payloadPaths])`.

2. **Complete Remote Enumeration (`verifyRemoteNamespace`):**
   - Runs `mc --config-dir <dir> ls --recursive --json <remotePrefix>/`.
   - Parses NDJSON line-by-line; fails closed (`VERIFICATION_FAILED` = 7) on malformed JSON, `item.status === 'error'`, unexpected entry types, invalid keys, duplicate remote keys, unexpected remote objects, or missing expected objects.
   - Ignores `type === 'folder'` directory markers.

---

## 3. Remaining Limitations & Next Milestone

1. Concurrent replication attempts targeting the same `backupId` are not atomically serialized (deferred to S3 SDK `If-None-Match: *`).
2. `docker-compose.yml` `backup` service wiring for `REMOTE_MINIO_ALIAS`, `REMOTE_MINIO_BUCKET`, and `MC_HOST_<remoteAlias>` remains deferred to a separate milestone.
