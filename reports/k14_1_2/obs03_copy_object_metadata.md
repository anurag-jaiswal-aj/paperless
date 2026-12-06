# Phase 2D.1K.14.1.2 — Finding OBS-3: CopyObject Payload Metadata

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-3** identified a defect in how object size metadata was tracked for server-side S3 copy operations:

1. **S3 Protocol Asymmetry:** AWS SDK v3 `CopyObjectCommand` returns a `CopyObjectResult` containing `ETag` and `LastModified`, but **does not return `ContentLength`**.
2. **Schema Defaulting to Zero:** In `server/src/models/storageJournal.js:84-88`, the Mongoose schema for `StorageJournal` defined:
   ```javascript
   payloadSize: {
     type: Number,
     default: 0,
     min: 0
   }
   ```
3. **Omission in `StorageService.copyFile`:** Because `copyFile` did not receive a byte buffer from the caller, it did not specify `payloadSize` or `payloadHash` when creating the write-ahead journal entry. Consequently, Mongoose silently populated `payloadSize: 0` in the database.
4. **Verifier Stage D Failure:** In `recoveryVerifier.js:769`, the verifier compared:
   ```javascript
   if (typeof j.payloadSize === 'number' && j.payloadSize >= 0 && invEntry.size !== j.payloadSize) {
     addFailure(
       DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH,
       `Payload size mismatch for "${j.destinationKey}": journal has ${j.payloadSize}, inventory has ${invEntry.size}`
     );
   }
   ```
   Because `0` is a number $\ge 0$, any copied object that had a non-zero byte size in MinIO inventory (e.g. 2048 bytes) failed verification with `JOURNAL_PAYLOAD_SIZE_MISMATCH` (observed 2048, journal has 0).

---

## 2. Distinction: Empty File (0 Bytes) vs Unpopulated Metadata (`null`)

In distributed storage semantics:
- `0` is an authoritative, valid byte count representing an empty file (e.g., a `.touch` file or an empty response payload).
- `null` represents unpopulated, unknown, or not applicable metadata (e.g., server-side copy where content length was not probed).

Defaulting `payloadSize` to `0` conflated an empty file with absent metadata.

---

## 3. Implemented Remediation

### 3.1 Schema Default Update (`server/src/models/storageJournal.js`)
The schema default for `payloadSize` was updated from `0` to `null`:

```javascript
// server/src/models/storageJournal.js:84-88
payloadSize: {
  type: Number,
  default: null,
  min: 0
},
```

### 3.2 Metadata Propagation in `StorageService.copyFile` (`server/src/services/StorageService.js`)
`StorageService.copyFile` was updated to accept `options.payloadSize` and `options.payloadHash`, defaulting to `null` if omitted:

```javascript
// server/src/services/StorageService.js:227-248
const payloadSize = typeof options.payloadSize === 'number' ? options.payloadSize : null;
const payloadHash = options.payloadHash || null;

if (shouldJournal) {
  await StorageJournal.create([
    {
      operationId,
      type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
      bucket,
      sourceKey,
      destinationKey,
      payloadSize,
      payloadHash,
      formId: options.formId || null,
      reservationLeaseId: options.reservationLeaseId || null,
      status: STORAGE_JOURNAL_STATUS.DISPATCHED
    }
  ], { session: null });
}
```

### 3.3 Verifier Stage D Null-Safety (`server/src/utils/recoveryVerifier.js`)
In Stage D, the payload size validation was updated to only compare byte lengths when `typeof j.payloadSize === 'number' && j.payloadSize >= 0`:

```javascript
// server/src/utils/recoveryVerifier.js:930-938
if (typeof j.payloadSize === 'number' && j.payloadSize >= 0) {
  if (invEntry.size !== j.payloadSize) {
    addFailure(
      DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH,
      `Payload size mismatch for "${key}": journal has ${j.payloadSize}, inventory has ${invEntry.size}`
    );
  }
}
```

If `j.payloadSize === null`, the verifier verifies that the object exists in MinIO inventory and accounts for its key, but skips the size equality assertion.

---

## 4. Test Evidence & Verification

| Test Case | Scenario | Expected Decision | Observed Code |
| :--- | :--- | :--- | :--- |
| **Case 40** | `PutObject` with declared `payloadSize: 0` mismatches inventory file of 1024 bytes | `FAIL` | `JOURNAL_PAYLOAD_SIZE_MISMATCH` |
| **Case 50** | `CopyObject` with declared `payloadSize: 2048` matches inventory file of 2048 bytes | `PASS` | None (Validated) |
| **Case 51** | `CopyObject` with `payloadSize: null` and inventory file of 4096 bytes | `PASS` | None (Null allowed) |
| **Case 52** | `CopyObject` with declared `payloadSize: 2048` mismatches inventory file of 4096 bytes | `FAIL` | `JOURNAL_PAYLOAD_SIZE_MISMATCH` |

OBS-3 is closed and verified.
