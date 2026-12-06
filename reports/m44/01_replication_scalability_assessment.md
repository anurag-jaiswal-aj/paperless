# M44 — Replication Scalability & Live-Readiness Assessment

## 1. Verdict
**READY WITH LIMITATIONS** (Safe for small synthetic staging validation; **NOT READY** for production-scale backups > 10 MiB per artifact until streaming SHA-256 verification replaces `execFileAsync` buffering).

## 2. Current Verification Model (`backup/scripts/replicate.mjs`)
- Validates local source via M39A (`validateTargetDirectory` + `verifyManifest`).
- Uploads `mongo/`, `objects/`, `manifest.json` sequentially via `mc cp`, then `BACKUP_COMPLETE.json` **last**.
- Verifies remote `BACKUP_COMPLETE.json`, `manifest.json`, and every entry in `manifest.files` via `mc cat` (`execFileAsync` with `maxBuffer: 10 * 1024 * 1024`).

## 3. Concrete Scalability & Correctness Defects Found
1. **10 MiB `maxBuffer` Hard Limit (Agent A):** `defaultExecCommand` uses `execFileAsync(..., { maxBuffer: 10 * 1024 * 1024 })`. Any artifact > 10 MiB triggers `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` and fails with `VERIFICATION_FAILED` (`7`).
2. **UTF-8 Binary Decoding Bug (Agent A):** `execFileAsync` defaults to `encoding: 'utf8'`, decoding binary `.bson`/`.pdf` stdout as UTF-8 before `Buffer.from(..., 'utf8')`, which can corrupt non-UTF-8 bytes and cause false SHA-256 mismatches.
3. **2x Network Bandwidth:** Full upload + full `mc cat` download.
4. **No Remote Inventory / Extra-Object Check (Agent C):** Verifies only files listed in `manifest.files`; does not list `${remotePrefix}/` for unexpected objects.
5. **Concurrent Prefix Contention (Agent B):** No remote lock; concurrent runs on the same `backupId` can interleave.

## 4. Recommended Follow-Up Milestone
**M45 — Streaming Replication Verification (`spawn` + `crypto.createHash('sha256')`):**
Replace `execFileAsync` for `mc cat` artifact verification with `child_process.spawn` streaming `stdout` directly into `crypto.createHash('sha256')` (eliminating the 10 MiB `maxBuffer` limit, O(1) memory, and raw binary byte preservation).
