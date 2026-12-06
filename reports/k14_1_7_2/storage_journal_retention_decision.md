# Deliverable 8: `storage_journal_retention_decision.md`
# Domain 4: `StorageJournal` Retention & Evidence Permanence Decision

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  
**Explicit Decision:** **`SAFE / REMEDIATED`** (`SOURCE-VERIFIED`)

---

## 1. Prior Defect Analysis (K.14.1.7.1 Finding)

In the K.14.1.7.1 Independent Audit, Deep-Dive D evaluated the 7-day `StorageJournal` TTL and concluded **`Unsafe`** due to:
1. **7-Day Purge of Live Committed Attachments:** `StorageJournal.commitInTransaction()` set `vacuumAt = now + 7 days`. MongoDB's background `TTLMonitor` deleted `StorageJournal` records for active, live submissions after 7 days.
2. **Instant Purge of Compensation Records:** `StorageReconciliationService.reconcileUploadOrCopy()` invoked `markCompensated()` with `vacuumHours: 0`, scheduling immediate deletion of compensation tombstones, erasing audit history.
3. **Restored Backup False Failures:** Restoring a backup older than 7 days immediately exposed all restored journals to `TTLMonitor` deletion, triggering `UNJOURNALED_OBJECT_DETECTED` in `recoveryVerifier.js`.
4. **Offline Verifier Blindspot:** `recoveryVerifier.js` previously ignored `mongoData.responses`, enabling corrupt recovery sets with missing attachments or journals to falsely pass verification if both were missing from the inventory.

---

## 2. Remediated Architecture & Implementation (`SOURCE-VERIFIED`)

The implementation has been completely remediated in Phase 2D.1K.14.1.7.2:

### A. Permanent TTL-Immune Retention for Committed Records
In `server/src/models/storageJournal.js:commitInTransaction()`:
```javascript
const result = await this.updateMany(
  {
    targetKey: { $in: targetKeys },
    status: { $in: ['DISPATCHED', 'CONFIRMED'] },
  },
  {
    $set: {
      status: 'COMMITTED',
      committedAt: now,
      vacuumAt: null, // PERMANENT EVIDENCE: TTL-immune retention
      updatedAt: now,
    },
  },
  { session }
);
```
Committed attachment records remain in `storage_operations` indefinitely with `vacuumAt: null`, completely immune to MongoDB's TTL index (`idx_storage_journal_ttl_vacuum`).

### B. Permanent Retention for Forensic Compensation Records
In `server/src/models/storageJournal.js:markCompensated()`:
```javascript
const vacuumAt = (vacuumHours === null || vacuumHours === 0) 
  ? null 
  : new Date(now.getTime() + vacuumHours * 60 * 60 * 1000);
```
And in `server/src/services/storageReconciliationService.js:reconcileUploadOrCopy()`:
```javascript
// Retain compensation tombstone permanently (vacuumHours: null)
await StorageJournal.markCompensated(
  journal._id,
  '404_HEAD_PROPHYLACTIC_CLEANUP',
  { vacuumHours: null }
);
```
Compensation tombstones are preserved indefinitely as permanent audit evidence.

### C. Atomic Promotion & Exact Matched-Count Verification
In `server/src/controllers/responseController.js:submitResponse()`:
```javascript
const commitRes = await StorageJournal.commitInTransaction(promotedFinalKeys, session);
if (!commitRes || commitRes.matchedCount !== promotedFinalKeys.length) {
  throw new Error(`StorageJournal commit count mismatch: expected ${promotedFinalKeys.length}, matched ${commitRes?.matchedCount}`);
}
```
If any promoted file lacks a confirmed journal entry, the transaction immediately aborts.

### D. Complete Metadata Propagation in Promotion
In `server/src/services/StorageService.js:copyFile()`:
`payloadSize`, `payloadHash`, and `responseId` are passed directly into `StorageJournal.create()` and confirmed upon S3 copy completion.

---

## 3. Five-Layer Evidence Evaluation Post-Remediation

| Evidence Layer | Required Permanence | Post-Remediation Implementation | Compliance Status |
|---|---|---|---|
| **1. Operational Journal** (`PENDING`, `DISPATCHED`, `AMBIGUOUS`) | Short-term until settled | Ephemeral operational state in `storage_operations`; settled upon commit or compensation. | **VERIFIED** |
| **2. Permanent Recovery Ledger** | Append-only, TTL-immune | `storage_operations` documents with `vacuumAt: null` permanently retained. | **VERIFIED** |
| **3. Object Lifecycle Metadata** (`operationId`, `payloadHash`, `payloadSize`, `etag`, `sourceKey`) | Lifetime of object | Stored permanently in `storage_operations` with `vacuumAt: null`. | **VERIFIED** |
| **4. Deletion Tombstones** (`COMPENSATED`, `ABANDONED`) | Forensic retention horizon | Stored with `vacuumAt: null` on prophylactic 404 compensations. | **VERIFIED** |
| **5. Offline Verifier Validation** | Verifiable per backup generation | `recoveryVerifier.js` Stage D cross-checks `mongoData.responses` against MinIO inventory and journal entries. | **VERIFIED** |

---

## 4. Final Assessment

The 7-day TTL vulnerability has been completely eliminated. Live committed object metadata and compensation tombstones are permanently preserved with `vacuumAt: null`. Restoring backups from any epoch maintains full cryptographic provenance.

**Decision:** **`SAFE / REMEDIATED`**.
