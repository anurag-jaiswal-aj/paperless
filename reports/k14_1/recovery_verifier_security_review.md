# Paperless Phase 2D.1K.14.1 — Recovery Verifier Security Review

**Document Version:** 1.0.0  
**Phase:** 2D.1K.14.1 (Offline Recovery Verifier Implementation)  
**Security Classification:** Adversarial & Defensive Security Assessment  
**Target:** `server/src/utils/recoveryVerifier.js`  

---

## 1. Threat Model & Adversarial Assumptions

The recovery verifier operates under a **Zero-Trust Input Model**:
1. **Untrusted Recovery Bundles:** Any recovery set supplied to the verifier may be crafted by a malicious actor or corrupted by network/disk faults.
2. **Path Traversal Attacks:** Recovery set manifests might declare relative paths attempting to access system files (e.g. `../../../../etc/passwd` or `../../.env`).
3. **Symlink Escapes:** Files or directories inside the recovery bundle may be symlinks pointing to sensitive host paths or production databases.
4. **Denial of Service (Oversized Inputs):** Manifests or inventories could be gigabytes in size, attempting to exhaust V8 heap memory.
5. **Execution Hijacking:** Malicious recovery sets might contain scripts or commands attempting to invoke shell execution during verification.
6. **Side-Effect Ingress:** Invoking the verifier must never connect to live databases or start application background workers.

---

## 2. Defensive Controls Implemented

### 2.1 Canonical Path Resolution & Boundary Jailing
- `assertSafePath` resolves every artifact path using `path.resolve(recoveryRoot, relativePath)`.
- It explicitly rejects paths containing null bytes (`\0`).
- It checks that the canonical resolved path starts with `canonicalRoot + path.sep` (or equals `canonicalRoot`).
- If an artifact path points outside `recoveryRoot`, verification terminates immediately with `PATH_TRAVERSAL_DETECTED`.

### 2.2 Symlink Escape Prevention
- `assertSafePath` performs `fs.lstatSync` on the resolved target.
- If the target is a symbolic link, `fs.realpathSync` resolves the true underlying target on disk.
- If the real target lies outside `canonicalRoot`, verification aborts with `SYMLINK_ESCAPE_DETECTED`.

### 2.3 Strict Resource Limits & Streaming
- Manifest file reading is capped at `MAX_MANIFEST_BYTES` (5 MB).
- Inventory and MongoDB dump readings are capped at `MAX_INVENTORY_BYTES` (100 MB).
- Cryptographic hash recomputation (`computeFileSha256`) uses Node.js streams (`fs.createReadStream`) with `{ flags: 'r' }` to avoid loading full payloads into contiguous memory buffers.

### 2.4 Command Execution Prohibition
- The verifier contains zero calls to `child_process.exec`, `execSync`, `spawn`, `fork`, or `eval`.
- The verifier does not evaluate scripts, plugins, or executable hooks embedded in manifest metadata.

### 2.5 Zero Network & Daemon Isolation
- The verifier imports only native Node.js core modules (`fs`, `path`, `crypto`).
- It does not import `mongoose`, `MongoClient`, `@aws-sdk/client-s3`, or `quiescenceService.initialize()`.
- It cannot open network sockets, connect to MongoDB, connect to MinIO, or trigger TTLMonitor routines.

### 2.6 Read-Only Guarantees
- All filesystem operations are strictly read-only: `fs.readFileSync`, `fs.statSync`, `fs.lstatSync`, `fs.realpathSync`, `fs.createReadStream` with flag `'r'`.
- The verifier never invokes `fs.writeFileSync`, `fs.unlinkSync`, `fs.mkdirSync`, `fs.renameSync`, or any mutating syscall.

---

## 3. Residual Risks & Mitigations

| Threat | Residual Risk Level | Mitigating Control |
| :--- | :--- | :--- |
| **Malformed JSON Bomb** | Negligible | Size limits (5 MB / 100 MB) bound JSON parsing memory and CPU consumption. |
| **Race Condition on Symlink** | Low | Verifier is designed for static offline recovery sets; realpath is validated before reading. |
| **Secret Leakage in Diagnostic Logs** | None | Verifier outputs only metadata (keys, sizes, hashes, diagnostic codes); never logs file contents. |
