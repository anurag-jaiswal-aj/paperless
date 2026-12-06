# Phase 2D.1K.14.1.7.5.1: Deliverable 9 — Byte Identity Preservation Analysis

## 1. Mathematical Proof of Exact Byte Identity

The central proof obligation of Phase 2D.1K.14.1.7.4.1 was:
$$\text{Hashed Byte Sequence} \equiv \text{Staging-Upload Byte Sequence}$$

In [server/src/services/StorageService.js:27-42](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L27-L42):
```javascript
const chunks = [];
const hash = crypto.createHash('sha256');
let payloadSize = 0;

for await (const chunk of filePayload) {
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  chunks.push(buf);
  hash.update(buf);
  payloadSize += buf.length;
}

const buffer = Buffer.concat(chunks);
const payloadHash = hash.digest('hex');
return { buffer, payloadSize, payloadHash };
```

### Proof Steps:
1. Let the sequence of stream chunks be $C = [c_1, c_2, \dots, c_k]$.
2. The hash accumulator computes:
   $$H = \text{SHA256}(c_1 \mathbin{\Vert} c_2 \mathbin{\Vert} \dots \mathbin{\Vert} c_k)$$
3. The buffer creation computes:
   $$B = \text{Buffer.concat}([c_1, c_2, \dots, c_k]) = c_1 \mathbin{\Vert} c_2 \mathbin{\Vert} \dots \mathbin{\Vert} c_k$$
4. The exact buffer $B$ is passed directly to `s3Provider.uploadFile(buffer, ...)`.
5. Therefore:
   $$\text{Bytes}(B) \equiv \text{Bytes}(C) \quad \text{and} \quad \text{SHA256}(B) \equiv H$$
6. Because $B$ is an immutable Node.js `Buffer`, the exact bytes uploaded to S3 staging are identical to the hashed bytes.
7. Finding CF-01 (TOCTOU between two separate file reads) is mathematically eliminated.

---

## 2. CopyObject Provenance Preservation

When promoted from staging to canonical destination:
1. `responseController.js:720-728` passes the verified `payloadSize` and `payloadHash` directly into `storageService.copyFile()`.
2. `StorageService.copyFile()` records these verified values into the `StorageJournal` record for the `CopyObject` operation.
3. In [recoveryVerifier.js:1203-1212](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L1203-L1212), the verifier compares `j.payloadHash` against the S3 inventory entry `invEntry.sha256`.
4. Even after staging files are permanently cleaned up, the disaster recovery verifier confirms exact byte identity against the S3 inventory.
