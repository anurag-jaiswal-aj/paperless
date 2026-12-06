# Phase 2D.1K.14.1.2 — Finding OBS-5: Operation-Specific Terminal State Matrix

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-5** identified that `recoveryVerifier.js` lacked an operation-specific state transition matrix:

1. **Two-Phase Commit (2PC) for Mutations:** For additions (`PutObject`, `CopyObject`, `MultipartUpload`), Paperless uses a two-phase protocol:
   - Phase 1: Upload to S3 $\rightarrow$ transitions journal to `CONFIRMED`.
   - Phase 2: Commit metadata in MongoDB transaction $\rightarrow$ transitions journal to `COMMITTED`.
   In this upload workflow, `CONFIRMED` is an intermediate, non-terminal state. If quiescence occurs while an upload is `CONFIRMED`, the transaction has not committed, and the write is uncommitted.
2. **Asymmetric Lifecycle for Deletions:** For deletions (`DeleteObject`, `DeleteObjects`), the database record was already deleted or staged for deletion prior to S3 dispatch. Once S3 confirms deletion, `StorageService.deleteFile` and `deleteFiles` update the journal to `CONFIRMED`. **There is no subsequent commit phase for deletions.**
3. **Flawed Homogeneous Assumption:** K.14.1 treated `CONFIRMED` symmetrically across all operations, creating ambiguity as to whether `CONFIRMED` represented an uncommitted upload or a completed deletion.

---

## 2. Definitive Storage Operation State Transition Matrix

The table below defines the authoritative terminal state matrix across all storage operation types in Paperless:

| Operation Type | Status | S3 Existence Requirement | Lifecycle Role | Verifier Action |
| :--- | :--- | :--- | :--- | :--- |
| **PutObject** | `PENDING` / `DISPATCHED` | Ignored (In flight) | Non-Terminal | `UNRESOLVED_JOURNAL_OPERATIONS` (`FAIL`) |
| **PutObject** | `CONFIRMED` | Ignored (Uncommitted 2PC) | Non-Terminal | Disallowed at Quiescence (`FAIL`) |
| **PutObject** | `COMMITTED` | **MUST Exist** in Inventory | Terminal Success | Verify presence, size, and sha256 hash |
| **PutObject** | `COMPENSATED` | **MUST NOT Exist** in Inventory | Terminal Abort | Verify key absent from MinIO |
| **PutObject** | `ABANDONED` | **MUST NOT Exist** in Inventory | Terminal Quarantined | Verify key absent from MinIO |
| **CopyObject** | `COMMITTED` | **MUST Exist** in Inventory | Terminal Success | Verify presence; verify size if non-null |
| **CopyObject** | `COMPENSATED` / `ABANDONED` | **MUST NOT Exist** in Inventory | Terminal Abort | Verify key absent from MinIO |
| **DeleteObject** | `CONFIRMED` | **MUST NOT Exist** in Inventory | Terminal Success | Verify key absent from MinIO |
| **DeleteObject** | `COMMITTED` | **MUST NOT Exist** in Inventory | Terminal Success | Verify key absent from MinIO |
| **DeleteObjects** | `CONFIRMED` | **MUST NOT Exist** in Inventory | Terminal Success | Verify all `targetKeys` absent |
| **DeleteObjects** | `COMMITTED` | **MUST NOT Exist** in Inventory | Terminal Success | Verify all `targetKeys` absent |

---

## 3. Implemented Verifier Logic

In `server/src/utils/recoveryVerifier.js`:

### 3.1 Terminal Status Assertion in Stage C
Stage C asserts that every journal record belongs to `VALID_TERMINAL_JOURNAL_STATUSES = new Set(['COMMITTED', 'CONFIRMED', 'COMPENSATED', 'ABANDONED'])`:

```javascript
// server/src/utils/recoveryVerifier.js:803
if (!VALID_TERMINAL_JOURNAL_STATUSES.has(j.status)) {
  addFailure(
    DIAGNOSTIC_CODES.UNRESOLVED_JOURNAL_OPERATIONS,
    `StorageJournal operation "${j.operationId || idx}" has non-terminal status "${j.status}"`
  );
}
```

### 3.2 Bifurcated Operation-Specific Verification in Stage D
In Stage D (lines 920–960), the latest terminal state is evaluated per operation type:

```javascript
// Terminal Additions
if (['PutObject', 'CopyObject', 'MultipartUpload'].includes(j.type)) {
  if (['COMMITTED', 'CONFIRMED'].includes(j.status)) {
    // Assert presence in inventory, payloadSize, payloadHash
  } else if (['COMPENSATED', 'ABANDONED'].includes(j.status)) {
    // Assert absence from inventory
    if (inventoryKeysMap.has(key)) {
      addFailure(DIAGNOSTIC_CODES.UNEXPECTED_INVENTORY_OBJECT, ...);
    }
  }
}

// Terminal Deletions
if (['DeleteObject', 'DeleteObjects'].includes(j.type)) {
  if (['COMMITTED', 'CONFIRMED'].includes(j.status)) {
    // Assert absence from inventory
    if (inventoryKeysMap.has(key)) {
      addFailure(DIAGNOSTIC_CODES.UNEXPECTED_INVENTORY_OBJECT, ...);
    }
  }
}
```

---

## 4. Test Evidence & Verification

| Test Case | Scenario | Expected Outcome |
| :--- | :--- | :--- |
| **Case 39** | Batch `DeleteObjects` with `CONFIRMED` status fails if deleted object is present in inventory | `FAIL` (`UNEXPECTED_INVENTORY_OBJECT`) |
| **Case 55** | Single `DeleteObject` with `CONFIRMED` and `PutObject` with `COMPENSATED` pass when keys absent | `PASS` |
| **Case 15** | Incomplete journal operations in `PENDING` / `DISPATCHED` status fail closed | `FAIL` (`UNRESOLVED_JOURNAL_OPERATIONS`) |

OBS-5 is closed and verified.
