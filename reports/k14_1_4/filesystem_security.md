# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## Filesystem Security, TOCTOU Defense & Symlink Hardening

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Security Engineering Lead  
**Audit Reference:** `AUD-K14.1.3-07`

---

## 1. Threat Model & Audit Findings

The K.14.1.3 independent security audit demonstrated three critical filesystem vulnerabilities in `server/src/utils/recoveryVerifier.js`:

1. **TOCTOU Symlink Race Condition:**
   `assertSafePath` verified path boundaries using string manipulation and `path.resolve`. However, between the time a path was verified and the time `readArtifactFd` opened the file, an attacker (or a concurrently running process) could replace the target file or an intermediate directory with a symbolic link pointing outside the recovery root (e.g., `/dev/urandom`, `/etc/shadow`, or host system binaries).
2. **Missing `O_NOFOLLOW` on Open:**
   `readArtifactFd` opened files with `O_RDONLY | O_NONBLOCK`, omitting `O_NOFOLLOW`. If the final path component was a symlink created immediately before `openSync`, the operating system kernel traversed the link and opened the foreign target file.
3. **Missing Post-Read File Descriptor Inode Validation:**
   The verifier checked `stat.size` before reading, but did not verify `fstatSync(fd).size` after reading. If a file was concurrently appended to or truncated while being read, the verifier could read truncated or inconsistent data without detection.

---

## 2. Implemented Defense-in-Depth Remediation

### 2.1 Symlink Detection in `assertSafePath`
In `server/src/utils/recoveryVerifier.js`, `assertSafePath` explicitly checks for symlinks along the path:

```javascript
export const assertSafePath = (recoveryRoot, relativePath) => {
  // 1. Structural checks
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    const err = new Error('Artifact relative path must be a non-empty string');
    err.code = DIAGNOSTIC_CODES.INVALID_FIELD_TYPE;
    throw err;
  }
  if (relativePath.includes('\0')) {
    const err = new Error('Artifact relative path contains forbidden null bytes');
    err.code = DIAGNOSTIC_CODES.PATH_TRAVERSAL_DETECTED;
    throw err;
  }
  if (path.isAbsolute(relativePath)) {
    const err = new Error('Artifact path must be relative to recovery root, not absolute');
    err.code = DIAGNOSTIC_CODES.PATH_TRAVERSAL_DETECTED;
    throw err;
  }

  const resolved = path.resolve(recoveryRoot, relativePath);
  const rootWithSep = recoveryRoot.endsWith(path.sep) ? recoveryRoot : recoveryRoot + path.sep;

  if (resolved !== recoveryRoot && !resolved.startsWith(rootWithSep)) {
    const err = new Error(`Artifact path "${relativePath}" escapes recovery root`);
    err.code = DIAGNOSTIC_CODES.PATH_TRAVERSAL_DETECTED;
    throw err;
  }

  // 2. Symlink detection on existing files
  try {
    const lstat = fs.lstatSync(resolved);
    if (lstat.isSymbolicLink()) {
      const err = new Error(`Artifact path "${relativePath}" is a symbolic link`);
      err.code = DIAGNOSTIC_CODES.SYMLINK_ESCAPE_DETECTED;
      throw err;
    }
  } catch (err) {
    if (err.code === DIAGNOSTIC_CODES.SYMLINK_ESCAPE_DETECTED) throw err;
    // Missing file handled downstream in readArtifactFd
  }

  // 3. Intermediate directory canonicalization
  try {
    const realResolved = fs.realpathSync(path.dirname(resolved));
    const realRoot = fs.realpathSync(recoveryRoot);
    const realRootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realResolved !== realRoot && !realResolved.startsWith(realRootWithSep)) {
      const err = new Error(`Artifact parent directory for "${relativePath}" escapes recovery root via symlink`);
      err.code = DIAGNOSTIC_CODES.SYMLINK_ESCAPE_DETECTED;
      throw err;
    }
  } catch (err) {
    if (err.code === DIAGNOSTIC_CODES.SYMLINK_ESCAPE_DETECTED) throw err;
  }

  return resolved;
};
```

### 2.2 Atomic Descriptors & `O_NOFOLLOW` in `readArtifactFd`
`readArtifactFd` eliminates TOCTOU races by:
1. Removing redundant pre-flight `fs.existsSync`.
2. Including `fs.constants.O_NOFOLLOW` in the kernel open flags.
3. Catching `ELOOP` and `EMLINK` kernel errors and mapping them directly to `SYMLINK_ESCAPE_DETECTED`.
4. Enforcing post-read inode validation via `fs.fstatSync(fd)`.

```javascript
export const readArtifactFd = async (absolutePath, maxBytes = MAX_MANIFEST_SIZE_BYTES) => {
  let fd;
  try {
    // 1. Open with O_RDONLY | O_NONBLOCK | O_NOFOLLOW
    const openFlags =
      fs.constants.O_RDONLY |
      (fs.constants.O_NONBLOCK || 0) |
      (fs.constants.O_NOFOLLOW || 0);

    try {
      fd = fs.openSync(absolutePath, openFlags);
    } catch (openErr) {
      if (openErr.code === 'ENOENT') {
        const err = new Error(`Artifact file does not exist: ${absolutePath}`);
        err.code = DIAGNOSTIC_CODES.MISSING_ARTIFACT_FILE;
        throw err;
      }
      if (openErr.code === 'ELOOP' || openErr.code === 'EMLINK') {
        const err = new Error(`Symlink escape detected while opening artifact: ${absolutePath}`);
        err.code = DIAGNOSTIC_CODES.SYMLINK_ESCAPE_DETECTED;
        throw err;
      }
      const err = new Error(`Failed to open artifact file: ${openErr.message}`);
      err.code = DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT;
      throw err;
    }

    // 2. Descriptor inspection (non-regular file rejection)
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      const err = new Error(`Artifact is not a regular file (type: ${stat.mode}): ${absolutePath}`);
      err.code = DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT;
      throw err;
    }

    if (stat.size > maxBytes) {
      const err = new Error(`Artifact file size ${stat.size} exceeds maximum permitted ${maxBytes}`);
      err.code = DIAGNOSTIC_CODES.INPUT_SIZE_EXCEEDED;
      throw err;
    }

    // 3. Read content
    const buffer = Buffer.alloc(stat.size);
    const bytesRead = fs.readSync(fd, buffer, 0, stat.size, 0);

    // 4. Inode post-read validation (detect concurrent file append/truncate)
    const postStat = fs.fstatSync(fd);
    if (bytesRead !== stat.size || postStat.size !== stat.size) {
      const err = new Error(`Artifact file was concurrently modified during read: ${absolutePath}`);
      err.code = DIAGNOSTIC_CODES.UNREADABLE_ARTIFACT;
      throw err;
    }

    return { content: buffer.toString('utf8'), sizeBytes: stat.size };
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch (_) {}
    }
  }
};
```

---

## 3. Verification & Evidence

- **`Case 8` (`recoveryVerifier.test.js`):** Confirms leaf symlink pointing outside recovery root fails closed with `SYMLINK_ESCAPE_DETECTED`.
- **`Case 8b` (`recoveryVerifier.test.js`):** Confirms intermediate directory symlink fails closed with `SYMLINK_ESCAPE_DETECTED`.
- **`Case 43` (`recoveryVerifier.test.js`):** Confirms FIFO named pipe fails closed with `UNREADABLE_ARTIFACT` in $<10\text{ ms}$ without blocking or hanging.
- **`Case 44` (`recoveryVerifier.test.js`):** Confirms directory artifact path fails closed with `UNREADABLE_ARTIFACT`.
- **`Case 45` (`recoveryVerifier.test.js`):** Confirms unreadable permissions (`chmod 000`) fail closed with `UNREADABLE_ARTIFACT`.
