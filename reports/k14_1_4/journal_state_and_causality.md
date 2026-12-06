# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## StorageJournal Semantics, Terminal State Matrix & Causality Model

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Distributed Systems Specialist  
**Audit References:** `AUD-K14.1.3-03`, `AUD-K14.1.3-04`, `AUD-K14.1.3-05`

---

## 1. StorageJournal State Transition Matrix

The `StorageJournal` tracks the lifecycle of every object mutation across S3/MinIO and MongoDB. In K.14.1.2, a critical semantic error conflated the meaning of `CONFIRMED` between additions and deletions.

### 1.1 Terminal vs Non-Terminal Status Matrix

| Operation Category | Operation Types | Admitted Terminal Statuses | Rejected / Non-Terminal Statuses | Diagnostic Code on Rejection |
| :--- | :--- | :--- | :--- | :--- |
| **Additions** | `PutObject`, `CopyObject`, `MultipartUpload` | `COMMITTED`, `COMPENSATED`, `ABANDONED` | `PENDING`, `DISPATCHED`, `CONFIRMED`, `RECONCILING` | `UNRESOLVED_JOURNAL_OPERATIONS` |
| **Deletions** | `DeleteObject`, `DeleteObjects` | `CONFIRMED`, `COMMITTED`, `COMPENSATED`, `ABANDONED` | `PENDING`, `DISPATCHED`, `RECONCILING` | `UNRESOLVED_JOURNAL_OPERATIONS` |

### 1.2 Justification for Additions vs Deletions Bifurcation (AUD-K14.1.3-05)
In the Paperless two-phase upload protocol:
1. When a client uploads a file into staging, `StorageService` creates a `PutObject` record with `status: DISPATCHED`.
2. Once S3 responds with HTTP 200 and ETag, the status becomes `CONFIRMED`. **However, at this point, the file is only staged in S3 and is not yet committed to any form or response.**
3. Only when the client successfully commits the form submission does the status transition to `COMMITTED`. If the submission is aborted, the staged file is cleaned up and transitions to `COMPENSATED` or `ABANDONED`.
4. Therefore, any addition in `CONFIRMED` status found in a recovery set represents an incomplete in-flight transaction. Admitting `CONFIRMED` additions in K.14.1.2 was a serious false-positive defect. In K.14.1.4, additions in `CONFIRMED` status are strictly rejected with `UNRESOLVED_JOURNAL_OPERATIONS`.
5. Conversely, for `DeleteObject`, once S3 purges the file, the operation is `CONFIRMED` and scheduled for 7-day TTL tombstone retention (`vacuumAt`). Hence `CONFIRMED` is terminal for deletions.

---

## 2. Causality and Chronological Ordering Model (AUD-K14.1.3-03)

In real-world distributed execution, an operation created at $T_0$ may complete or be updated at $T_2$ due to network delays or retries, while an operation created at $T_1$ completes at $T_1$. Sorting by `createdAt` inverted true causality.

### 2.1 Completion Timestamp Precedence
In `server/src/utils/recoveryVerifier.js` Stage D, timestamps are resolved using completion precedence:

```javascript
const getJournalTimestamp = (journal) => {
  const raw = journal.updatedAt || journal.createdAt;
  if (!raw) return null;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? time : null;
};
```

Entries for each unique key are sorted chronologically:
1. **Primary Sort:** `timeA - timeB` (completion timestamp).
2. **Secondary Sort (Tie-Breaker):** MongoDB `_id` string comparison (or ObjectId hex).
3. **Tertiary Sort:** Original array order index.

### 2.2 Ambiguous Causal Ordering Detection
If two conflicting operations on the same key share identical or indeterminate timestamps, the system cannot mathematically establish the intended final state of the object:

```javascript
for (let i = 0; i < entries.length - 1; i++) {
  const curr = entries[i].journal;
  const next = entries[i + 1].journal;
  const timeCurr = getJournalTimestamp(curr);
  const timeNext = getJournalTimestamp(next);

  const isIndeterminate = timeCurr === null || timeNext === null;
  const isIdentical =
    timeCurr !== null && timeNext !== null && Math.abs(timeCurr - timeNext) === 0;

  const isConflicting =
    curr.type !== next.type ||
    (curr.type === next.type &&
      (curr.payloadSize !== next.payloadSize || curr.payloadHash !== next.payloadHash));

  if ((isIndeterminate || isIdentical) && isConflicting) {
    addBlocker(
      DIAGNOSTIC_CODES.CAUSAL_ORDERING_AMBIGUOUS,
      `Key "${key}" has conflicting operations ("${curr.operationId}" [${curr.type}], "${next.operationId}" [${next.type}]) with identical or indeterminate completion timestamps`
    );
    break;
  }
}
```

**Key Improvements:**
- Detects **opposing operations** (e.g. `PutObject` vs `DeleteObject`) with identical timestamps.
- Detects **same-type overwrites** (e.g. `PutObject` vs `PutObject` with differing payloads) with identical timestamps.
- Emits `CAUSAL_ORDERING_AMBIGUOUS` and yields `decision: BLOCKED` (preventing false admission).

---

## 3. CopyObject Integrity & Relational Verification (AUD-K14.1.3-04)

`CopyObject` operations in S3 duplicate data server-side without streaming bytes through the application node. In some workflows, `payloadSize` and `payloadHash` are null in the journal.

### 3.1 The Vulnerability in K.14.1.2
K.14.1.2 made `payloadSize` and `payloadHash` null-tolerant for `CopyObject`, allowing corrupted or arbitrary copy entries to receive a `PASS` with zero integrity verification.

### 3.2 The K.14.1.4 Relational Verification Algorithm
When `payloadSize` or `payloadHash` is omitted on `CopyObject`:
1. The verifier requires `j.sourceKey` to be non-empty and present.
2. The verifier looks up `sourceKey` in the recovery inventory (`inventoryKeysMap.get(j.sourceKey)`).
3. If `sourceKey` is absent from the recovery inventory, verification FAILS closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
4. If `sourceKey` is present:
   - Size comparison: Destination object size in inventory MUST equal source object size in inventory. Mismatch triggers `JOURNAL_PAYLOAD_SIZE_MISMATCH`.
   - Hash comparison: If SHA-256 hashes are present on both source and destination inventory entries, they MUST match. Mismatch triggers `JOURNAL_PAYLOAD_HASH_MISMATCH`.

---

## 4. Verification & Evidence

- **`Case 57` (`recoveryVerifier.test.js`):** Confirms `CONFIRMED` PutObject fails closed with `UNRESOLVED_JOURNAL_OPERATIONS`.
- **`Case 49` & `Case 58` (`recoveryVerifier.test.js`):** Confirms opposing operations and same-type overwrite conflicts with identical timestamps block admission with `CAUSAL_ORDERING_AMBIGUOUS`.
- **`Case 51` (`recoveryVerifier.test.js`):** Confirms `CopyObject` lacking metadata and missing source key fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
- **`Case 51b` (`recoveryVerifier.test.js`):** Confirms `CopyObject` with null metadata passes when source key is verified in inventory.
- **`Case 64` & `Case 65` (`recoveryVerifier.test.js`):** Confirms `CopyObject` fails closed on source vs destination size or hash mismatches.
