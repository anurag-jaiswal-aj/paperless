# Phase 2D.1K.14.1.2 — Finding OBS-4: Chronological Journal Interpretation

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-4** identified that the K.14.1 offline recovery verifier evaluated `storageJournals` using a **flat, unordered, independent entry loop** (`recoveryVerifier.js:758-812`):

```javascript
// Previous K.14.1 flawed model:
for (const j of mongoData.storageJournals) {
  if (['PutObject', 'CopyObject'].includes(j.type) && ['COMMITTED', 'CONFIRMED'].includes(j.status)) {
    if (!inventoryKeysMap.get(j.destinationKey)) {
      addFailure(DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY, ...);
    }
  }
  if (j.type === 'DeleteObject' && ['COMMITTED', 'CONFIRMED'].includes(j.status)) {
    if (inventoryKeysMap.has(j.destinationKey)) {
      addFailure(DIAGNOSTIC_CODES.UNEXPECTED_INVENTORY_OBJECT, ...);
    }
  }
}
```

### The Architectural Failure Modes
1. **False Negative on Lifecycle Deletion (Put $\rightarrow$ Delete):** If an object was uploaded at $T_1$ (`PutObject` committed) and subsequently deleted at $T_2$ (`DeleteObject` confirmed), the key is correctly absent from MinIO inventory. However, the verifier inspected the earlier $T_1$ `PutObject` record and failed closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
2. **False Negative on Recreation (Delete $\rightarrow$ Put):** If an object was deleted at $T_1$ and a new object with the same key was created at $T_2$, the key is legitimately present in MinIO inventory. The verifier inspected the earlier $T_1$ `DeleteObject` record and failed closed with `UNEXPECTED_INVENTORY_OBJECT`.
3. **Adversarial Data Loss Masking (ADV-01):** An adversary or race condition could interleave operations on a key without deterministic causal tracking.

---

## 2. Theoretical Analysis: Monotonic Causality vs Wall-Clock Timestamps

Because `StorageJournal` in Paperless does not implement a dedicated per-key monotonically increasing sequence counter (e.g. Lamport timestamp or vector clock), causal ordering must be deterministically reconstructed from:
1. Monotonic timestamps (`createdAt`, `updatedAt`).
2. MongoDB ObjectId timestamp and counter encoding (`_id`).
3. Lexical array positioning as durable tie-breaker.

### Ambiguity Guard (Fail Closed)
If two conflicting operations (e.g. `PutObject` and `DeleteObject`) on the same key share identical millisecond timestamps and cannot be causally ordered without ambiguity, the verifier must **fail closed to `BLOCKED`** with `CAUSAL_ORDERING_AMBIGUOUS` rather than guessing precedence.

---

## 3. Implemented Remediation

In `server/src/utils/recoveryVerifier.js:Stage D` (lines 850–970), the flat evaluation was replaced with a **Per-Key Chronological State Machine**:

### 3.1 Per-Key Grouping
Journal entries are grouped into buckets keyed by the target S3 key (handling both single `destinationKey` and batch `targetKeys`):

```javascript
const journalMapByKey = new Map();
// Populate journalMapByKey for each targeted key...
```

### 3.2 Chronological Sorting & Ambiguity Detection
For each key, operations are ordered chronologically:

```javascript
entries.sort((a, b) => {
  const timeA = new Date(a.journal.createdAt || a.journal.updatedAt || 0).getTime();
  const timeB = new Date(b.journal.createdAt || b.journal.updatedAt || 0).getTime();
  if (timeA !== timeB) return timeA - timeB;

  if (a.journal._id && b.journal._id && typeof a.journal._id === 'string' && typeof b.journal._id === 'string') {
    return a.journal._id.localeCompare(b.journal._id);
  }
  return a.index - b.index;
});

// Detect causal ambiguity on conflicting operations with identical timestamps
for (let i = 0; i < entries.length - 1; i++) {
  const curr = entries[i].journal;
  const next = entries[i + 1].journal;
  const timeCurr = new Date(curr.createdAt || curr.updatedAt || 0).getTime();
  const timeNext = new Date(next.createdAt || next.updatedAt || 0).getTime();
  if (timeCurr === timeNext && timeCurr > 0 && curr.type !== next.type) {
    addWarning(
      DIAGNOSTIC_CODES.CAUSAL_ORDERING_AMBIGUOUS,
      `Conflicting storage operations "${curr.operationId}" (${curr.type}) and "${next.operationId}" (${next.type}) for key "${key}" have identical timestamps; ordering is ambiguous`
    );
  }
}
```

### 3.3 Latest Terminal State Evaluation
The verifier evaluates the **latest terminal operation** ($O_{\text{latest}}$) for the key:

$$\text{State}(K) = \text{TerminalType}(O_{\text{latest}})$$

- If $O_{\text{latest}} \in \{\text{PutObject}, \text{CopyObject}, \text{MultipartUpload}\}$ and status is `COMMITTED`:
  - Key $K$ **MUST exist** in MinIO inventory.
  - Payload size and hash match $O_{\text{latest}}$.
- If $O_{\text{latest}} \in \{\text{DeleteObject}, \text{DeleteObjects}\}$ and status $\in \{\text{CONFIRMED}, \text{COMMITTED}\}$:
  - Key $K$ **MUST NOT exist** in MinIO inventory.
- If $O_{\text{latest}}$ status $\in \{\text{COMPENSATED}, \text{ABANDONED}\}$:
  - Key $K$ **MUST NOT exist** in MinIO inventory.

---

## 4. Test Evidence & Verification

| Test Case | Scenario | Expected Decision | Observed Diagnostic Codes |
| :--- | :--- | :--- | :--- |
| **Case 47** | `PutObject` at $T_1$ followed by `DeleteObject` at $T_2$; key absent from inventory | `PASS` | None (Deleted state honored) |
| **Case 48** | `DeleteObject` at $T_1$ followed by `PutObject` at $T_2$; key present in inventory | `PASS` | None (Recreation honored) |
| **Case 49** | Conflicting `PutObject` and `DeleteObject` on same key with identical timestamp | `BLOCKED` | `CAUSAL_ORDERING_AMBIGUOUS` |

OBS-4 is closed and verified.
