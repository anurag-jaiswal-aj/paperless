# Paperless Phase 2D.1K.14.1 — Offline Recovery-Set Contract Specification

**Document Version:** 1.0.0  
**Phase:** 2D.1K.14.1 (Offline Recovery Verifier Implementation)  
**Security Classification:** Zero-Trust Distributed System Specification  
**Status:** Canonical Engineering Contract  

---

## 1. Executive Summary & Purpose

The **Paperless Recovery-Set Contract** establishes the strict, versioned interface between physical storage capture mechanisms and the **Offline Recovery Verifier** (`server/src/utils/recoveryVerifier.js`).

The verifier evaluates whether a supplied offline recovery set is structurally intact, internally consistent, cryptographically uncorrupted, and safe to admit into service. The verifier operates in a strictly read-only mode without network access, without connecting to MongoDB or MinIO instances, and without triggering application startup or background daemons.

---

## 2. Architectural Baseline & Reality Constraints

Inspection of the Paperless codebase (`server/src/models/backupLease.js`, `server/src/models/storageJournal.js`, `server/src/services/quiescenceService.js`, `server/src/services/storageService.js`) reveals the following architectural realities:

1. **MongoDB Metadata Tracking:**
   - `BackupLease['singleton']` tracks `status`, `leaseId`, `version`, `generation`, `quiescedAt`, `ttlMonitorDisabled`, and `activeInstanceId`.
   - `StorageJournal` tracks atomic file lifecycle states: `PENDING`, `DISPATCHED`, `CONFIRMED`, `AMBIGUOUS`, `RECONCILING`, `COMMITTED`, `COMPENSATED`, and `ABANDONED`.
2. **MinIO / S3 Storage Reality:**
   - Objects are written with standard AWS SDK `PutObjectCommand`.
   - **Generation Tracking Gap:** MinIO does *not* natively tag objects with the MongoDB lease generation or epoch. No cross-store generation-matching metadata exists on MinIO objects.
   - **Late PUT Uncertainty:** A static inventory file or snapshot cannot independently prove that no client-initiated HTTP PUT was in-flight at the moment of capture unless a hardware/network freeze or complete quiescence drain was enforced.
3. **Fail-Closed Contract Rule:**
   - If an artifact claims cross-store generation identity, but the underlying storage engine does not support or provide verifiable proof for it, the verifier must classify the property as `NOT_VERIFIABLE_OFFLINE` or `BLOCKED` rather than fabricating synthetic trust.

---

## 3. Recovery Set Layout & Directory Structure

A valid recovery set is rooted at an isolated directory `<recovery_root>`. All paths referenced inside the manifest must resolve strictly within `<recovery_root>`.

```
<recovery_root>/
├── manifest.json                  # Canonical recovery set manifest (UTF-8 JSON)
├── mongo/
│   ├── backup.json                # Exported/dumped MongoDB collection records (JSON/BSON)
│   └── metadata.json              # Optional auxiliary database dump metadata
└── minio/
    ├── inventory.json             # Object inventory listing (JSON array)
    └── objects/                   # (Optional) Physical payload objects if bundled
```

---

## 4. Manifest Schema Specification (`manifest.json`)

The manifest is an invariant JSON document adhering to Schema Version `1.0.0`.

### 4.1 Top-Level Fields

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | `string` | **Mandatory** | Must strictly equal `"1.0.0"`. |
| `recoverySetId` | `string` | **Mandatory** | Unique non-empty string identifier (UUIDv4 recommended). |
| `createdAt` | `string` | **Mandatory** | ISO 8601 UTC timestamp of manifest creation. |
| `capturedBy` | `string` | Optional | Identifier of backup orchestrator or operator. |
| `verifierVersion` | `string` | **Mandatory** | Target verifier engine version (e.g. `"1.0.0"`). |
| `storage` | `object` | **Mandatory** | Target storage bucket and namespace configuration. |
| `artifacts` | `object` | **Mandatory** | Map of declared storage artifacts (MongoDB, MinIO). |
| `quiescence` | `object` | **Mandatory** | Declared application quiescence and drain state. |
| `captureProtocol` | `object` | **Mandatory** | Sequence and ordering evidence of the capture. |
| `unresolvedLateOperationsDeclared` | `boolean` | **Mandatory** | Flag declaring if in-flight operations were possible. |

### 4.2 Storage Sub-Schema (`storage`)

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `bucket` | `string` | **Mandatory** | Target MinIO bucket name (e.g. `"paperless"`). Non-empty. |
| `prefix` | `string` | Optional | Prefix constraint (e.g. `"forms/"`). Default `""`. |

### 4.3 Artifacts Sub-Schema (`artifacts`)

#### `artifacts.mongo`

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `path` | `string` | **Mandatory** | Path relative to `<recovery_root>`. Traversal (`..`) prohibited. |
| `sizeBytes` | `integer` | **Mandatory** | Declared file size in bytes (integer $\ge 0$). |
| `sha256` | `string` | **Mandatory** | 64-character lowercase hex SHA-256 digest of the file. |
| `format` | `string` | **Mandatory** | `"json"`, `"bson"`, or `"archive"`. |
| `declaredGeneration` | `integer` | Optional | Monotonic generation recorded in `BackupLease`. |
| `leaseId` | `string` | Optional | Quiescence lease ID active during capture. |

#### `artifacts.minio`

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `path` | `string` | **Mandatory** | Path relative to `<recovery_root>`. Traversal (`..`) prohibited. |
| `sizeBytes` | `integer` | **Mandatory** | Declared file size in bytes (integer $\ge 0$). |
| `sha256` | `string` | **Mandatory** | 64-character lowercase hex SHA-256 digest of the file. |
| `format` | `string` | **Mandatory** | `"inventory_json"`. |
| `objectCount` | `integer` | **Mandatory** | Total number of objects listed in the inventory ($\ge 0$). |
| `totalSizeBytes`| `integer` | **Mandatory** | Aggregated payload size of all objects listed ($\ge 0$). |

### 4.4 Quiescence Sub-Schema (`quiescence`)

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `leaseId` | `string` | **Mandatory** | Non-empty lease identifier active at capture time. |
| `status` | `string` | **Mandatory** | Must be `"QUIESCED"` or `"DRAINED"`. |
| `admissionFreeze` | `boolean` | **Mandatory** | True if HTTP/mutation admission was frozen. |
| `workerHalt` | `boolean` | **Mandatory** | True if background workers/schedulers were confirmed halted. |
| `storageFreeze` | `boolean` | **Mandatory** | True if datastore write barrier was fully asserted. |
| `quiescedAt` | `string` | Optional | ISO 8601 timestamp of quiescence transition. |
| `drainedAt` | `string` | Optional | ISO 8601 timestamp when zero in-flight operations verified. |

### 4.5 Capture Protocol Sub-Schema (`captureProtocol`)

| Field Name | Type | Presence | Description |
| :--- | :--- | :--- | :--- |
| `protocol` | `string` | **Mandatory** | Declared protocol (e.g. `"PROTOCOL_D"`, `"MANUAL"`). |
| `order` | `array<string>` | **Mandatory** | Strict ordered sequence of capture actions. |
| `declaredTimestamps` | `object` | Optional | Captured timestamps for sequence verification. |

Valid `order` sequences for Protocol D:
`["STORAGE_FREEZE", "MINIO_INVENTORY", "MONGO_CAPTURE", "UNQUIESCE"]` or
`["STORAGE_FREEZE", "MINIO_SNAPSHOT", "MONGO_SNAPSHOT", "UNQUIESCE"]`.

---

## 5. MinIO Object Inventory Schema (`inventory.json`)

The MinIO inventory file must be a JSON array of objects representing all storage objects captured in the bucket/prefix.

Each entry must satisfy:
```json
{
  "key": "forms/123/response_abc/document.pdf",
  "size": 1048576,
  "etag": "d41d8cd98f00b204e9800998ecf8427e",
  "lastModified": "2026-11-24T12:00:00.000Z",
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

- `key`: `string`, non-empty, unique within the inventory (no duplicate keys allowed).
- `size`: `integer` $\ge 0$.
- `etag`: `string`, non-empty.
- `lastModified`: `string`, ISO 8601 timestamp.
- `sha256`: Optional `string`, 64-char hex digest.

---

## 6. MongoDB Metadata Schema (`backup.json`)

To enable zero-network offline verification of database state, the MongoDB artifact must contain the captured state of critical system collections:

```json
{
  "recoverySetId": "rs-20261124-001",
  "backupLease": {
    "_id": "singleton",
    "status": "QUIESCED",
    "leaseId": "lease-abc-123",
    "generation": 3,
    "version": 42,
    "ttlMonitorDisabled": true,
    "activeInstanceId": null
  },
  "storageJournals": [
    {
      "operationId": "op-put-001",
      "type": "PutObject",
      "bucket": "paperless",
      "destinationKey": "forms/123/response_abc/document.pdf",
      "status": "COMMITTED",
      "payloadSize": 1048576,
      "payloadHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    }
  ]
}
```

---

## 7. Unsupported, Unavailable, & Unverifiable Properties

The contract explicitly designates the following properties as **UNVERIFIABLE OFFLINE**:

1. **Cross-Store Hardware Atomicity:** No static files can prove that two independent physical storage backends were snapshotted at the identical atomic microsecond.
2. **Absence of In-Flight Remote HTTP PUTs:** A static file listing cannot prove that a network client was not mid-stream uploading bytes unless backed by cryptographic/network freeze proofs.
3. **MinIO Object Generation:** MinIO schema does not store MongoDB lease epochs; cross-store generation equivalence is therefore fundamentally `NOT_VERIFIABLE_OFFLINE`.
4. **Binary MongoDB Dump Internals:** If a binary `.archive` dump is provided without a structural JSON descriptor, the verifier cannot parse BSON without restoring or executing unsafe external utilities.

---

## 8. Path Traversal & Security Constraints

The verifier executes with zero trust toward the recovery set:
1. **Root Jail:** Every path in `manifest.json` is resolved using `path.resolve(recoveryRoot, targetPath)`. If the resolved path does not start with `path.resolve(recoveryRoot) + path.sep`, verification fails immediately with `PATH_TRAVERSAL_DETECTED`.
2. **Symlink Boundary Defense:** Any path that is a symbolic link pointing outside `<recovery_root>` is rejected immediately with `SYMLINK_ESCAPE_DETECTED`.
3. **Execution Prohibition:** The verifier will never execute executable binaries, scripts, or hooks found inside the recovery set.
4. **Input Size Caps:**
   - `manifest.json`: Max 5 MB.
   - `inventory.json`: Max 100 MB.
   - Files exceeding these limits fail closed with `INPUT_SIZE_EXCEEDED`.
