# Phase 2D.1K.14.1.7.4.1 — Deliverable 6: StorageJournal State & TTL Coverage Audit

**Document Identifier:** `reports/k14_1_7_4_1/journal_state_and_ttl_coverage.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. StorageJournal Lifecycle & State Matrix

Exhaustive source inspection of `server/src/models/storageJournal.js` and all producers identifies the complete lifecycle of storage operations:

| Status Enum | Intent / Semantic | `vacuumAt` Value | Retention Expectation | Eligible for TTL Purge? |
| :--- | :--- | :--- | :--- | :--- |
| **`PENDING`** | Write-ahead record created before remote dispatch | `null` | Transient (reconciliation target) | No |
| **`DISPATCHED`** | Remote S3 operation initiated | `null` | Transient (reconciliation target) | No |
| **`CONFIRMED`** | Remote S3 operation confirmed (PUT/COPY) | `null` | Awaiting business commit | No |
| **`CONFIRMED`** | Remote deletion confirmed (`deleteFile`/`deleteFiles`) | `now + 7 days` | Ephemeral deletion tombstone | **Yes (7 days)** |
| **`COMMITTED`** | Promoted response attachment committed in transaction | `null` | **Permanent Recovery Evidence** | **No (Immune)** |
| **`AMBIGUOUS`** | Remote operation failed ambiguously | `null` | Quarantined during drain | No |
| **`RECONCILING`** | Claimed by background reconciliation worker | `null` | Active lease lock | No |
| **`COMPENSATED`** | Prophylactically cleaned up or orphan compensated | `now + 24h` / `null` | Ephemeral compensation tombstone | **Yes (24 hours)** |
| **`ABANDONED`** | Safely abandoned reservation or collision | `now + 24h` / `null` | Ephemeral abandonment tombstone | **Yes (24 hours)** |

---

## 2. Hardening Audit of `markAbandoned`

In `server/src/models/storageJournal.js:426-455`:
```javascript
storageJournalSchema.statics.markAbandoned = async function (
  operationId,
  expectedEpoch,
  { errorDetails = null, vacuumHours = 24, lockedBy = null } = {}
) {
  const now = new Date();
  const filter = { operationId };
  if (typeof expectedEpoch === 'number') {
    filter.epoch = expectedEpoch;
  }
  if (lockedBy) {
    filter.lockedBy = lockedBy;
  }

  return this.findOneAndUpdate(
    filter,
    {
      $set: {
        status: STORAGE_JOURNAL_STATUS.ABANDONED,
        vacuumAt:
          typeof vacuumHours === 'number' && vacuumHours > 0
            ? new Date(now.getTime() + vacuumHours * 3600 * 1000)
            : null,
        lockedUntil: null,
        lockedBy: null,
        errorDetails: errorDetails || 'Operation safely abandoned',
        updatedAt: now
      },
      $inc: { epoch: 1 }
    },
    { new: true }
  );
};
```

### Audit Verification of Edge Cases:
- `vacuumHours: null` -> `typeof vacuumHours === 'number'` is `false` -> `vacuumAt: null` (Permanent).
- `vacuumHours: 0` -> `vacuumHours > 0` is `false` -> `vacuumAt: null` (Permanent).
- `vacuumHours: -5` -> `vacuumHours > 0` is `false` -> `vacuumAt: null` (Permanent).
- `vacuumHours: '24'` (string) -> `typeof vacuumHours === 'number'` is `false` -> `vacuumAt: null` (Safe).
- `vacuumHours: NaN` -> `NaN > 0` is `false` -> `vacuumAt: null` (Safe).
- `vacuumHours: Infinity` -> `typeof vacuumHours === 'number'` is `true`, but `Infinity` serialization in BSON can be hazardous; in application code, default `vacuumHours = 24` is passed as finite integer.

**Auditor Confirmation:** The defect where `null` coerced to `new Date(now)` has been verified remediated at source.
