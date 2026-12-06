# Paperless Phase 2D.1K.14.1 — Offline Recovery Verification Pipeline

**Document Version:** 1.0.0  
**Phase:** 2D.1K.14.1 (Offline Recovery Verifier Implementation)  
**Component:** `server/src/utils/recoveryVerifier.js`  
**Execution Topology:** Strictly Isolated Offline Process  

---

## 1. Pipeline Architecture

The **Offline Recovery Verifier** implements a 6-stage deterministic verification pipeline designed to validate decoupled MongoDB and MinIO recovery artifacts before admitting them to service.

```mermaid
flowchart TD
    Start(["Input: recoveryRoot"]) --> StageA["Stage A: Manifest & Path Validation"]
    StageA -->|Pass| StageB["Stage B: Cryptographic & Size Integrity"]
    StageA -->|Fail| FailClosed(["Outcome: FAIL / BLOCKED"])
    
    StageB -->|Pass| StageC["Stage C: MongoDB Metadata Inspection"]
    StageB -->|Fail| FailClosed
    
    StageC -->|Pass| StageD["Stage D: MinIO Inventory & Cross-Ref"]
    StageC -->|Fail| FailClosed
    
    StageD -->|Pass| StageE["Stage E: Cross-Store Protocol & Fencing"]
    StageD -->|Fail| FailClosed
    
    StageE --> StageF["Stage F: Deterministic Decision Engine"]
    StageF --> Outcome{"Decision Evaluation"}
    
    Outcome -->|All mandatory checks verified| PASS(["PASS"])
    Outcome -->|Integrity/Schema/State Error| FAIL(["FAIL"])
    Outcome -->|Missing Evidence / Protocol Deviation| BLOCKED(["BLOCKED"])
    Outcome -->|Hardware Atomicity / Binary-only Dump| UNVERIFIABLE(["NOT_VERIFIABLE_OFFLINE"])
```

---

## 2. Stage-by-Stage Specification

### Stage A — Input and Manifest Validation
- **Root Directory Verification:** Validates that `recoveryRoot` exists, is accessible, and is a directory.
- **Manifest Read:** Checks `manifest.json` existence within `MAX_MANIFEST_BYTES` (5 MB).
- **Strict JSON Parsing:** Validates manifest syntax and top-level schema types.
- **Unknown Field Rejection:** Rejects unknown critical top-level fields to prevent configuration drift.
- **Schema Compatibility:** Enforces `schemaVersion === "1.0.0"`.
- **Path Traversal & Symlink Defense:** Resolves all relative artifact paths strictly against `recoveryRoot`. If any path escapes or resolves to a symlink pointing outside `recoveryRoot`, fails immediately with `PATH_TRAVERSAL_DETECTED` or `SYMLINK_ESCAPE_DETECTED`.

### Stage B — Artifact Integrity Verification
- **Existence & Readability:** Validates physical presence and file descriptors for declared MongoDB and MinIO artifacts.
- **Size Bounds & Exact Match:** Verifies that file sizes do not exceed resource limits (100 MB default) and match `sizeBytes` exactly.
- **Cryptographic Recomputation:** Streams file contents through Node.js `crypto.createHash('sha256')` and compares the resulting 64-character lowercase hex digest with the declared `sha256`.

### Stage C — MongoDB Recovery Metadata Verification
- **Format Inspection:** If format is binary archive (`format !== "json"`), emits `UNSUPPORTED_MONGO_FORMAT` (`NOT_VERIFIABLE_OFFLINE`) as offline inspection cannot execute external shell utilities.
- **Lease State Machine:** Validates that `BackupLease['singleton']` was in `QUIESCED` or `DRAINED` state at capture time. Fails if found in `NORMAL`, `DRAINING`, or `RECOVERY_REQUIRED`.
- **Lease ID & Generation Check:** Asserts that `leaseId` and `generation` match manifest declarations.
- **Mutual Exclusion & Fencing:** Confirms `activeInstanceId === null` (no concurrent application instance was registered) and `ttlMonitorDisabled === true`.
- **StorageJournal Inspection:** Scans all captured journal operations. Any records in non-terminal states (`PENDING`, `DISPATCHED`, `CONFIRMED`, `AMBIGUOUS`, `RECONCILING`) produce `UNRESOLVED_JOURNAL_OPERATIONS`. Only terminal states (`COMMITTED`, `COMPENSATED`, `ABANDONED`) are valid.

### Stage D — MinIO Object Inventory Metadata Verification
- **Inventory Schema:** Validates that `inventory.json` is a well-formed JSON array of object entries.
- **Key Uniqueness:** Asserts no duplicate object keys exist.
- **Inventory Metrics:** Asserts that item count matches `objectCount` and cumulative payload bytes match `totalSizeBytes`.
- **Storage Prefix Boundaries:** Asserts that all inventory keys adhere to the declared `storage.prefix`.
- **Cross-Store Journal Reconciliation:**
  - For every `COMMITTED` `PutObject` or `CopyObject` journal record: ensures the destination key exists in the MinIO inventory, payload size matches, and payload hash matches.
  - For every `COMMITTED` `DeleteObject`: ensures the object is NOT present in the inventory.

### Stage E — Cross-Store Consistency & Protocol Verification
- **Recovery Set Identity:** Asserts that MongoDB artifact and manifest declare the identical `recoverySetId`.
- **Generation Capability Gap:** Identifies that MinIO does not store MongoDB lease epochs; marks cross-store generation equivalence as `CROSS_STORE_GENERATION_UNVERIFIABLE`.
- **Capture Ordering Protocol:** Validates Protocol D ordering (`STORAGE_FREEZE -> MINIO -> MONGO -> UNQUIESCE`). Rejects `TIMESTAMP_ONLY` protocols as insufficient proof.
- **Quiescence Barrier Proofs:** Validates `admissionFreeze === true`, `workerHalt === true`, and `storageFreeze === true`.
- **Late-Operation Uncertainty:** Checks `unresolvedLateOperationsDeclared`. If true, emits `LATE_OPERATION_UNCERTAINTY`.
- **Distributed System Physical Limitation:** Always documents that offline verification cannot mathematically prove simultaneous hardware capture across decoupled physical stores (`OFFLINE_LIMITATION_CROSS_STORE_ATOMICITY`).

### Stage F — Deterministic Decision Engine
- Evaluates collected diagnostics using strict fail-closed priority:
  1. `FAIL`: Any error in Stages A–E (integrity, schema, path traversal, missing objects, unresolved journals, lease corruption).
  2. `BLOCKED`: Any warning (missing quiescence barrier proofs, invalid capture order, late-operation uncertainty).
  3. `NOT_VERIFIABLE_OFFLINE`: Unverifiable properties (binary MongoDB dump, generation matching gap).
  4. `PASS`: All mandatory checks satisfied with verified structural and cryptographic evidence.
