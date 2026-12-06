# Phase 2D.1K.14.1.7.4.1 — Deliverable 3: Byte-Level Provenance & Proof Obligation PO-A Audit

**Document Identifier:** `reports/k14_1_7_4_1/byte_level_provenance_proof.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Critical Proof Obligation: PO-A Analysis

Proof Obligation PO-A demands establishing the exact identity:
$$\text{Hashed Byte Sequence} \equiv \text{Staging-Upload Byte Sequence}$$

A hash calculated before upload is NOT sufficient mathematical evidence if the upload subsequently re-reads a mutable filesystem object.

### Source Inspection of `server/src/controllers/responseController.js`:
In lines 120–175:
```javascript
const computeUploadedFileMeta = async (file) => {
  if (!file) return { payloadSize: null, payloadHash: null };

  if (Buffer.isBuffer(file.buffer)) {
    return {
      payloadSize: file.buffer.length,
      payloadHash: crypto.createHash('sha256').update(file.buffer).digest('hex')
    };
  }

  if (file.path && fs.existsSync(file.path)) {
    try {
      const fileData = await fs.promises.readFile(file.path);
      return {
        payloadSize: fileData.length,
        payloadHash: crypto.createHash('sha256').update(fileData).digest('hex')
      };
    } catch {
      ...
    }
  }
...
};
```

And in lines 640–660:
```javascript
const fileMeta = await computeUploadedFileMeta(item.file);

const fileStream = item.file.path && fs.existsSync(item.file.path)
  ? fs.createReadStream(item.file.path)
  : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
...
await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, { ... });
```

---

## 2. Forensic Analysis of the Double-Read (TOCTOU Window)

### Case 1: In-Memory Buffers (`item.file.buffer`)
When Multer or a test fixture provides `item.file.buffer`:
1. `computeUploadedFileMeta` inspects `item.file.buffer` and computes `crypto.createHash('sha256').update(file.buffer).digest('hex')`.
2. `responseController.js` passes `item.file.buffer` to `storageService.uploadFile`.
3. In `StorageService.js:20-25`, `normalizePayload` processes the exact same buffer:
   `if (Buffer.isBuffer(filePayload)) { return { buffer: filePayload, payloadSize, payloadHash }; }`
- **Result for In-Memory Buffers:** Absolute byte identity ($\text{Hashed} \equiv \text{Uploaded}$).

### Case 2: Disk-Backed Temp Files (`item.file.path`)
In production deployment, Multer disk storage (`responseRoutes.js:285-295`) streams incoming multipart uploads to `/tmp/<random-uuid>`.
1. `computeUploadedFileMeta` executes `fs.promises.readFile(item.file.path)` and reads the bytes into memory buffer `fileData`, computing `fileData.length` and its SHA-256 digest.
2. In the subsequent line, `fs.createReadStream(item.file.path)` is invoked. This opens a **new read stream descriptor** on the filesystem path and streams bytes to S3.
3. While the temp file is in an unshared process directory, **two distinct reads occur against the filesystem path**.
4. If a local concurrent process modifies, appends, or truncates the file between `readFile()` and the consumption of `createReadStream()`, the bytes transmitted to S3 would differ from the precomputed hash.

---

## 3. Audit Classification of Proof Obligation PO-A

Under the uncompromising mandate of PO-A:
> *"A hash calculated before upload is not sufficient evidence if the upload later rereads a mutable file. Acceptable evidence must establish a stable byte source... If exact byte identity cannot be established, report F-05 as partially closed."*

### Auditor Finding:
While the K.14.1.7.4 implementation correctly eliminated the `null` metadata defect and successfully passed `payloadSize` and `payloadHash` into `StorageService.copyFile()`, **disk-backed uploads perform two separate reads of `file.path`**.

To achieve absolute mathematical closure for PO-A, the implementation must either:
- (A) Pass the in-memory `fileData` buffer directly to `uploadFile(fileData, ...)`.
- (B) Have `storageService.uploadFile()` return the verified `{ payloadSize, payloadHash }` that `normalizePayload` already computes internally on the single stream, passing that returned metadata to `copyFile`.

**Conclusion for PO-A:** Finding F-05 is **`PARTIALLY CLOSED — METADATA PASSING VERIFIED; DISK-BACKED SINGLE-READ IMMUTABILITY REMAINS OPEN`**.
