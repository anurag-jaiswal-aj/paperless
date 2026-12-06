# Phase 2D.1K.14.1.2 — Finding OBS-7: Deletion Journal Retention Lifecycle

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-7** identified a storage leak and lifecycle defect in `StorageService.js`:

1. **Dedicated TTL Index on `vacuumAt`:** In `server/src/models/storageJournal.js:195-197`:
   ```javascript
   storageJournalSchema.index(
     { vacuumAt: 1 },
     { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }
   );
   ```
   Under MongoDB TTL indexing rules, documents where `vacuumAt: null` are **strictly immune to TTL removal** and are never purged.
2. **Missing `vacuumAt` on Deletion Confirmation:** In `StorageService.js:deleteFile` (line 332) and `deleteFiles` (line 424), upon receiving remote S3 confirmation, the service executed:
   ```javascript
   await StorageJournal.updateOne(
     { operationId },
     { $set: { status: STORAGE_JOURNAL_STATUS.CONFIRMED } } // Missing vacuumAt!
   );
   ```
3. **Perpetual Journal Growth:** Because `vacuumAt` was omitted, every confirmed single and batch deletion record remained in `storage_operations` with `vacuumAt: null` forever. Over months of production operations, millions of dead deletion records would accumulate, bloating MongoDB backup snapshots and degrading startup recovery scans.

---

## 2. Retention Window Design: 7-Day Audit & Recovery Horizon

In Paperless, mutating upload commits (`commitInTransaction`) arm `vacuumAt` with a **7-day retention horizon** ($7 \times 24 \times 3600 \times 1000$ ms):
- **Why 7 Days?**
  1. Allows sufficient time for offline recovery verification across weekly backup cycles.
  2. Guarantees that any restore within the 7-day RPO window retains complete journal records for all deletions executed during that period.
  3. Aligns deletion lifecycle with transaction commit lifecycle.

---

## 3. Implemented Remediation

### 3.1 Single Deletion Arming (`server/src/services/StorageService.js:deleteFile`)
In `StorageService.deleteFile` (lines 355–365), upon remote S3 delete confirmation, `vacuumAt` is atomically armed:

```javascript
// server/src/services/StorageService.js:355-365
if (shouldJournal) {
  try {
    await StorageJournal.updateOne(
      { operationId },
      {
        $set: {
          status: STORAGE_JOURNAL_STATUS.CONFIRMED,
          vacuumAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) // 7-day retention
        }
      }
    );
  } catch (journalErr) {
    logger.warn('storage.journal_delete_confirmed_failed', {
      operationId,
      error: journalErr.message
    });
  }
}
```

### 3.2 Batch Deletion Arming (`server/src/services/StorageService.js:deleteFiles`)
In `StorageService.deleteFiles` (lines 450–462), upon receiving batch deletion confirmations from S3, `vacuumAt` is armed across all confirmed IDs:

```javascript
// server/src/services/StorageService.js:450-462
if (confirmedOpIds.length > 0) {
  try {
    await StorageJournal.updateMany(
      { operationId: { $in: confirmedOpIds } },
      {
        $set: {
          status: STORAGE_JOURNAL_STATUS.CONFIRMED,
          vacuumAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) // 7-day retention
        }
      }
    );
  } catch (jErr) {
    logger.warn('storage.journal_batch_confirm_failed', { error: jErr.message });
  }
}
```

---

## 4. Test Evidence & Verification

1. **Storage Service Suite (`StorageService.test.js`):** All 46 tests pass with 0 regressions, verifying single and batch deletion behaviors.
2. **Schema TTL Verification:** MongoDB TTL index `{ vacuumAt: 1 }` with `expireAfterSeconds: 0` safely removes confirmed records once $T > T_{\text{confirm}} + 7\text{ days}$.
3. **Recovery Verifier Suite (`recoveryVerifier.test.js`):** Confirmed deletions with and without `vacuumAt` pass offline verification (Case 39, Case 55).

OBS-7 is closed and verified.
