# M45 — Streaming Replication Verification & Binary-Safe Integrity Checking

**Verdict:** **PASS**  
**Scope:** Replace buffered `execFileAsync` remote artifact verification in `backup/scripts/replicate.mjs` with streaming, binary-safe SHA-256 verification using `child_process.spawn`, `node:stream/promises` `pipeline`, and `crypto.createHash('sha256')`.

---

## 1. Root Causes Resolved

1. **UTF-8 Binary Corruption:** `defaultExecCommand` used `execFileAsync` with default `'utf8'` encoding, decoding binary `.bson`/`.pdf` stdout bytes as UTF-8 text before `Buffer.from(..., 'utf8')` re-encoded them, corrupting non-UTF-8 byte sequences.
2. **10 MiB `maxBuffer` Limit:** `defaultExecCommand` enforced `maxBuffer: 10 * 1024 * 1024`, causing any remote artifact larger than 10 MiB to fail with `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` and buffering the entire artifact in memory.

---

## 2. Streaming Architecture

Implemented `defaultSpawnCommand` and `streamAndHashCommand` in [replicate.mjs](file:///Users/anurag/Developer/paperless/backup/scripts/replicate.mjs):

- **No shell interpolation:** `spawn(cmd, args, { ...options, shell: false, stdio: ['ignore', 'pipe', 'pipe'] })`.
- **Binary-safe incremental hashing:** `pipeline(child.stdout, crypto.createHash('sha256'))` consumes raw `Buffer` chunks directly without text decoding, `Buffer.concat()`, or full-artifact accumulation.
- **Stream backpressure:** `node:stream/promises` `pipeline` applies automatic backpressure between `child.stdout` and the `Hash` transform stream.
- **Coordinated completion:** `Promise.all([streamPromise, childExitPromise])` requires both normal `stdout` completion and `code === 0 && !signal` before `hash.digest('hex')` is returned.
- **Bounded, sanitized stderr:** `child.stderr` is capped at `MAX_STDERR_BYTES = 16 * 1024` and passed through `redactSecrets(..., secrets)` on error.
- **Cleanup:** `catch` terminates the child (`SIGTERM`) if still running and destroys `child.stdout` if not already destroyed; `finally` removes `error`, `close`, and `stderr` `data` listeners.
- **Compatibility:** `execCommand` (`defaultExecCommand`) is retained for `mc cp` and small JSON `mc cat` (`BACKUP_COMPLETE.json`, `manifest.json`).

---

## 3. Memory Behavior & Evidence

- **Structural evidence:** `streamAndHashCommand` never pushes `stdout` chunks into an array or calls `Buffer.concat()` on artifact data; each chunk is hashed immediately by `crypto.createHash('sha256')` via `pipeline`.
- **Instrumented test evidence:** Streaming 32 MiB in 64 KiB chunks in [replicateTooling.test.js](file:///Users/anurag/Developer/paperless/server/src/services/replicateTooling.test.js) completed with `process.memoryUsage().arrayBuffers` delta `< 8 MiB`.

---

## 4. Known Limitations & Follow-Up Work (Unchanged from M44)

1. No remote-prefix locking for concurrent replication attempts targeting the same `backupId`.
2. No remote listing (`mc ls`) to detect unexpected objects in `${remotePrefix}/`.
3. `docker-compose.yml` `backup` service does not yet wire `REMOTE_MINIO_ALIAS`, `REMOTE_MINIO_BUCKET`, or `MC_HOST_<remoteAlias>`.
