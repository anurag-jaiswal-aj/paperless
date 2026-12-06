# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## Offline Recovery Verifier Decision Policy & Two-Way Reconciliation

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Verification Protocol Lead  
**Audit References:** `AUD-K14.1.3-01`, `AUD-K14.1.3-02`, `AUD-K14.1.3-06`

---

## 1. Verifier Architecture & Fail-Closed Decision Hierarchy

The Offline Recovery Verifier (`server/src/utils/recoveryVerifier.js`) evaluates an immutable backup recovery set across four sequential, fail-closed verification stages (A, B, C, D).

### 1.1 Decision Hierarchy
The verifier returns one of four formal decision outcomes:
1. **`FAIL` (Precedence 1):** The recovery set is corrupt, incomplete, modified, structurally invalid, or contains unresolved mutations. Must NEVER be restored into production.
2. **`BLOCKED` (Precedence 2):** The recovery set cannot be safely admitted due to ambiguous causal ordering, unverified barrier protocol, or declared late operations. Admission is refused.
3. **`NOT_VERIFIABLE_OFFLINE` (Precedence 3):** The recovery set is in an opaque binary format (e.g. raw mongodump archive) or cross-datastore generations cannot be correlated offline without live database restore tooling.
4. **`PASS` (Precedence 4):** All cryptographic checksums, sizes, structures, durable barriers, journals, and object inventories match with mathematical completeness.

```mermaid
graph TD
    Start["Verify Recovery Set"] --> StageA["Stage A: Manifest & Filesystem Safety"]
    StageA -->|Pass| StageB["Stage B: Artifact Checksums & Descriptors"]
    StageA -->|Violation| Fail["FAIL"]
    StageB -->|Pass| StageC["Stage C: Barrier Invariants & Instance Reconciliation"]
    StageB -->|Violation| Fail
    StageC -->|Pass| StageD["Stage D: Two-Way Cross-Store Journal Reconciliation"]
    StageC -->|Violation| Fail
    StageC -->|Protocol/Barrier Gap| Block["BLOCKED"]
    StageD -->|Pass| Pass["PASS"]
    StageD -->|Mismatch/Missing| Fail
    StageD -->|Ambiguous Causality| Block
```

---

## 2. Stage Breakdown & Verification Policies

### Stage A: Manifest & Filesystem Hardening
- Validates that `manifest.json` exists, is valid JSON, and does not exceed the size ceiling (1 MB).
- Validates `schemaVersion` against supported versions (`1.0.0`).
- Validates path safety via `assertSafePath`:
  - Rejects null bytes, path traversal (`..`), and absolute paths.
  - Detects leaf and directory symlinks via `fs.lstatSync` and canonicalization (`SYMLINK_ESCAPE_DETECTED`).
- Rejects unknown critical manifest top-level fields (`UNKNOWN_CRITICAL_MANIFEST_FIELD`).

### Stage B: Artifact Checksums & Descriptor Integrity
- Reads artifact files using `readArtifactFd` with `O_NOFOLLOW` and post-read size check (`fstatSync(fd).size === stat.size`).
- Rejects non-regular files (FIFOs, directories, sockets) in $<100\text{ ms}$ without blocking.
- Computes SHA-256 over entire file bytes and compares against `manifest.artifacts.<artifact>.sha256`. Mismatch triggers `CHECKSUM_MISMATCH`.
- Asserts exact byte size match. Mismatch triggers `ARTIFACT_SIZE_MISMATCH`.

### Stage C: Quiescence Barrier Invariants & Instance Reconciliation
- Enforces `manifest.quiescence.status === 'QUIESCED'` (`INVALID_QUIESCENCE_STATUS`).
- Enforces `admissionFreeze === true` (`MISSING_ADMISSION_FREEZE_EVIDENCE`).
- Enforces `workerHalt === true` (`MISSING_WORKER_HALT_EVIDENCE`).
- Enforces `storageFreeze === true` (`MISSING_STORAGE_FREEZE_EVIDENCE`).
- **Database BackupLease Consistency:**
  - Verifies `bl.leaseId === manifest.quiescence.leaseId` (`LEASE_ID_MISMATCH`).
  - Verifies `bl.generation === declaredGeneration` (`LEASE_GENERATION_MISMATCH`).
  - Verifies `bl.storageLocked === true` (`STORAGE_FREEZE_BARRIER_UNVERIFIED`).
  - **Instance Lifecycle Reconciliation (AUD-K14.1.3-06):**
    - Offline cold capture: Manifest omits `activeInstanceId` or declares `null`. If `bl.activeInstanceId` is non-null, fails with `ACTIVE_INSTANCE_DETECTED`.
    - Online quiescence snapshot: Manifest declares `activeInstanceId`. If `bl.activeInstanceId !== manifest.quiescence.activeInstanceId`, fails with `ACTIVE_INSTANCE_DETECTED`. If barriers are not all verified, fails with `ACTIVE_INSTANCE_DETECTED`.
- Enforces terminal status matrix on `storageJournals`:
  - Additions (`PutObject`, `CopyObject`, `MultipartUpload`) must be `{ COMMITTED, COMPENSATED, ABANDONED }`.
  - Deletions (`DeleteObject`, `DeleteObjects`) must be `{ CONFIRMED, COMMITTED, COMPENSATED, ABANDONED }`.
  - Any non-terminal state fails closed with `UNRESOLVED_JOURNAL_OPERATIONS`.

### Stage D: Two-Way Cross-Store Journal Reconciliation
- **Bucket Scope Enforcement (AUD-K14.1.3-01 / OBS-6):**
  - Requires `manifest.storage.bucket` to be declared and non-empty.
  - StorageJournal entries referencing a null, missing, or mismatched bucket fail closed with `UNEXPECTED_STORAGE_BUCKET`.
- **Causal Ordering & Ambiguity Detection (AUD-K14.1.3-03):**
  - Sorts operations on each key by completion timestamp (`updatedAt || createdAt`).
  - Conflicting operations with identical or indeterminate timestamps block recovery with `CAUSAL_ORDERING_AMBIGUOUS`.
- **Direction 1 (Journal $\to$ Inventory):**
  - Terminal additions (`COMMITTED`) must exist in MinIO inventory with matching size and SHA-256 hash.
  - Terminal deletions (`CONFIRMED`, `COMMITTED`) must NOT exist in MinIO inventory.
  - CopyObject operations lacking metadata require source key presence in inventory and source-to-destination size/hash equality (AUD-K14.1.3-04).
- **Direction 2 (Inventory $\to$ Journal — AUD-K14.1.3-02):**
  - Enabled by default (`enforceTwoWayReconciliation = true`).
  - Every object in the MinIO inventory must be accounted for by an active `COMMITTED` journal entry in the recovery set.
  - Any unjournaled object in inventory fails closed with `UNJOURNALED_OBJECT_DETECTED`.

---

## 3. Verification & Evidence

All four stages are verified across 69 test cases in `server/src/utils/recoveryVerifier.test.js`:
- `Case 1`: Valid set passes (`PASS`).
- `Case 46` & `Case 59`: Foreign/null bucket rejected (`UNEXPECTED_STORAGE_BUCKET`).
- `Case 60`: Unjournaled inventory object rejected (`UNJOURNALED_OBJECT_DETECTED`).
- `Case 31`, `Case 61`, `Case 62`, `Case 63`: Instance lease reconciliation verified.
- `Case 49` & `Case 58`: Ambiguous causal ordering blocks admission (`CAUSAL_ORDERING_AMBIGUOUS`).
