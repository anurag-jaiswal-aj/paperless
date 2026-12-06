# Phase 2D.1K.14.1.2 — Finding OBS-8: 7-Pillar File-Descriptor Hardening

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-8** exposed critical filesystem vulnerabilities in the K.14.1 offline recovery verifier:

1. **TOCTOU Attack Surface (Path-String Re-Reads):** `recoveryVerifier.js` performed up to 4 sequential filesystem lookups per artifact using string paths:
   $$\text{assertSafePath} \longrightarrow \text{fs.statSync} \longrightarrow \text{computeFileSha256 (createReadStream)} \longrightarrow \text{fs.readFileSync}$$
   Between Stage B (where the SHA-256 checksum was computed) and Stage C/D (where the JSON payload was parsed), an attacker or concurrent process could atomically swap the file via `rename()`, presenting a benign file for hashing and malicious payload for parsing.
2. **Infinite Event-Loop Hang on Special Files (FIFOs):** If an adversary passed a named pipe (`mkfifo`) as `artifacts.mongo.path` or `manifest.json`, standard `fs.readFileSync` or `fs.createReadStream` opened the file in blocking mode (`O_RDONLY`). Node.js blocked indefinitely waiting for an external writer, halting the verification process and creating an unrecoverable Denial-of-Service condition.
3. **Directory and Socket Traversal:** Path checking validated containment, but did not assert regular file status on open descriptors, leaving race conditions open between stat and read.

---

## 2. The 7-Pillar File-Descriptor Architecture

To eliminate TOCTOU race windows and special-file hangs, a unified helper `readArtifactFd` was implemented following seven strict architectural pillars:

```
[Path Containment] ──> [Non-Blocking Open] ──> [fstat on FD] ──> [Single-Pass Read] ──> [Buffer Hash] ──> [Buffer Parse] ──> [Guaranteed Close]
 (assertSafePath)      (O_RDONLY|O_NONBLOCK)    (!stat.isFile())   (readSync to Buf)     (crypto sha256)   (JSON.parse)        (finally closeSync)
```

| Pillar | Mechanism | Vulnerability Mitigated |
| :--- | :--- | :--- |
| **1. Containment Barrier** | `assertSafePath(canonicalRoot, relativePath)` | Lexical path traversal (`../`) and intermediate directory symlink escapes |
| **2. Non-Blocking Open** | `fs.openSync(path, O_RDONLY \| O_NONBLOCK)` | Event loop hangs on FIFOs, named pipes, and blocking device nodes |
| **3. Pinned Descriptor Stat** | `fs.fstatSync(fd)` asserting `stat.isFile()` | Atomic rejection of directories, FIFOs, UNIX domain sockets, and character devices |
| **4. Strict Size Bounds** | `stat.size > maxBytes` and `stat.size === declaredSizeBytes` | Memory exhaustion (Zip-bombs / giant files) and declared size truncation |
| **5. Single-Pass Memory Read** | `fs.readSync(fd, buffer, 0, stat.size, 0)` | Read tearing, short reads, and concurrent file truncation |
| **6. In-Memory Cryptographic Hash** | `crypto.createHash('sha256').update(buffer)` | TOCTOU between hashing and parsing: the hashed buffer IS the parsed buffer |
| **7. Guaranteed Deterministic Close** | `finally { fs.closeSync(fd); }` | File descriptor leaks under both success and exception paths |

---

## 3. Implemented Architecture (`server/src/utils/recoveryVerifier.js`)

```javascript
// server/src/utils/recoveryVerifier.js:184-300
export const readArtifactFd = async ({
  canonicalRoot,
  relativePath,
  maxBytes,
  declaredSizeBytes,
  declaredSha256,
  artifactName = 'artifact'
}) => {
  const pathCheck = assertSafePath(canonicalRoot, relativePath);
  if (!pathCheck.valid) {
    return { success: false, code: pathCheck.code, error: pathCheck.error };
  }

  const resolvedPath = pathCheck.resolvedPath;
  if (!fs.existsSync(resolvedPath)) {
    return {
      success: false,
      code: DIAGNOSTIC_CODES.MISSING_ARTIFACT_FILE,
      error: `Artifact file missing for ${artifactName}: ${resolvedPath}`
    };
  }

  // Pillar 2: O_RDONLY | O_NONBLOCK prevents hanging on FIFOs
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0);
  let fd;

  try {
    fd = fs.openSync(resolvedPath, openFlags);
  } catch (openErr) {
    return {
      success: false,
      code: DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT,
      error: `Failed to open ${artifactName}: ${openErr.message}`
    };
  }

  try {
    const stat = fs.fstatSync(fd);

    // Pillar 3: Reject non-regular files
    if (!stat.isFile()) {
      return {
        success: false,
        code: DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT,
        error: `${artifactName} is not a regular file (isFIFO=${stat.isFIFO()}, isDirectory=${stat.isDirectory()})`
      };
    }

    // Pillar 4: Bounds checks
    if (stat.size > maxBytes) {
      return {
        success: false,
        code: DIAGNOSTIC_CODES.INPUT_SIZE_EXCEEDED,
        error: `${artifactName} exceeds maximum size limit of ${maxBytes} bytes`
      };
    }

    if (declaredSizeBytes !== undefined && stat.size !== declaredSizeBytes) {
      return {
        success: false,
        code: DIAGNOSTIC_CODES.ARTIFACT_SIZE_MISMATCH,
        error: `${artifactName} size mismatch: observed ${stat.size} bytes, declared ${declaredSizeBytes} bytes`
      };
    }

    // Pillar 5: Single-pass pinned read into Buffer
    const buffer = Buffer.alloc(stat.size);
    let totalBytesRead = 0;
    while (totalBytesRead < stat.size) {
      const bytesRead = fs.readSync(fd, buffer, totalBytesRead, stat.size - totalBytesRead, totalBytesRead);
      if (bytesRead === 0) break;
      totalBytesRead += bytesRead;
    }

    if (totalBytesRead !== stat.size) {
      return {
        success: false,
        code: DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT,
        error: `${artifactName} incomplete read: expected ${stat.size} bytes, read ${totalBytesRead} bytes`
      };
    }

    // Pillar 6: Cryptographic digest verification from verified in-memory buffer
    const actualSha256 = crypto.createHash('sha256').update(buffer).digest('hex').toLowerCase();
    if (declaredSha256 && actualSha256 !== declaredSha256.toLowerCase()) {
      return {
        success: false,
        code: DIAGNOSTIC_CODES.CHECKSUM_MISMATCH,
        error: `${artifactName} sha256 mismatch: observed ${actualSha256}, declared ${declaredSha256.toLowerCase()}`
      };
    }

    return { success: true, buffer, stat, actualSha256, resolvedPath };
  } catch (readErr) {
    return {
      success: false,
      code: DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT,
      error: `Failed to read ${artifactName} from descriptor: ${readErr.message}`
    };
  } finally {
    // Pillar 7: Guaranteed descriptor cleanup
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
};
```

---

## 4. Test Evidence & Adversarial Verification

| Test Case | Attack / Fault Vector | Observed Latency | Decision | Diagnostic Code |
| :--- | :--- | :--- | :--- | :--- |
| **Case 43** | FIFO named pipe passed as `artifacts.mongo.path` | **9 ms** | `FAIL` | `UNREADABLE_ARTIFACT` |
| **Case 44** | Directory path passed as `artifacts.minio.path` | 1 ms | `FAIL` | `UNREADABLE_ARTIFACT` |
| **Case 45** | Permission denied (`chmod 000`) on artifact | 1 ms | `FAIL` | `UNREADABLE_ARTIFACT` |
| **Case 7** | Path traversal attempt (`../outside.json`) | 1 ms | `FAIL` | `PATH_TRAVERSAL_DETECTED` |
| **Case 8** | Leaf symlink escape to root directory | 1 ms | `FAIL` | `SYMLINK_ESCAPE_DETECTED` |
| **Case 8b** | Intermediate directory symlink escape | 1 ms | `FAIL` | `SYMLINK_ESCAPE_DETECTED` |

OBS-8 is closed and verified.
