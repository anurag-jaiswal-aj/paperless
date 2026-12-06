# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## Storage Mutation Lifecycle, In-Flight Tracking & Barrier Coverage

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Storage Subsystem Lead  
**Audit Reference:** `AUD-K14.1.3-01`

---

## 1. Context & Architecture Defect

In Phase 2D.1K.14.1.2, the storage mutation barrier and quiescence drain mechanism contained four critical flaws:

1. **The 7-Day Quiescence Drain Deadlock:**
   In `server/src/services/quiescenceService.js` (lines 1251–1280), `checkDurableDatastoreDrain()` queried `StorageJournal` for any records in `CONFIRMED` status. While additions in `CONFIRMED` status represent uncommitted staging uploads (which must block drain), deletions in `CONFIRMED` status represent completed S3 purges that are intentionally retained with a 7-day TTL (`vacuumAt != null`) for audit trail and tombstone tracking. As a result, any deletion that completed successfully during the preceding 7 days permanently prevented the quiescence service from completing drain, resulting in a 100% reproducible drain timeout deadlock.
2. **Missing In-Flight Storage Mutation Tracking:**
   `StorageService.js` mutation methods (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) failed to invoke `trackStorageOperation(...)`. In-flight remote S3 operations were invisible to the drain barrier, permitting quiescence to transition to `QUIESCED` while an upload or deletion was still executing over the wire.
3. **Background Worker Barrier Bypasses:**
   Background services (`prefixSweepService.js` and `storageReconciliationService.js`) executed deletions directly against `s3Provider` without routing through `StorageService` or checking the mutation barrier. This allowed background workers to continue purging files during active backup quiescence.
4. **Omission of Admission and Instance Fencing Guards:**
   `StorageService` did not assert that mutation admission was open or that the instance deployment lease was valid prior to dispatching remote mutations.

---

## 2. Implemented Remediation

### 2.1 Bifurcated Quiescence Datastore Drain Query
In `server/src/services/quiescenceService.js` (`checkDurableDatastoreDrain`), the query was restructured into two distinct evaluation clauses:

```javascript
// 1. Uncommitted additions: any PutObject / CopyObject / MultipartUpload in CONFIRMED or non-terminal states
const pendingAdditionsCount = await StorageJournal.countDocuments({
  type: { $in: ['PutObject', 'CopyObject', 'MultipartUpload'] },
  status: {
    $in: [
      STORAGE_JOURNAL_STATUS.PENDING,
      STORAGE_JOURNAL_STATUS.DISPATCHED,
      STORAGE_JOURNAL_STATUS.CONFIRMED, // Uncommitted staging upload
      STORAGE_JOURNAL_STATUS.RECONCILING
    ]
  }
});

// 2. Unresolved deletions: DeleteObject / DeleteObjects that are pending, dispatched, reconciling, OR
// confirmed without a vacuumAt TTL timestamp (meaning tombstone retention was not finalized)
const pendingDeletionsCount = await StorageJournal.countDocuments({
  type: { $in: ['DeleteObject', 'DeleteObjects'] },
  $or: [
    {
      status: {
        $in: [
          STORAGE_JOURNAL_STATUS.PENDING,
          STORAGE_JOURNAL_STATUS.DISPATCHED,
          STORAGE_JOURNAL_STATUS.RECONCILING
        ]
      }
    },
    {
      status: STORAGE_JOURNAL_STATUS.CONFIRMED,
      vacuumAt: null // Deletions lacking TTL finalization block drain
    }
  ]
});
```

**Result:** Completed deletions with `status: CONFIRMED` and `vacuumAt != null` are recognized as terminal and safely bypass the drain barrier, completely eliminating the 7-day deadlock while strictly preserving drain safety.

### 2.2 Storage Mutation Gate (`assertStorageMutationAllowed`)
In `server/src/services/StorageService.js`, the gate function was hardened and exported:

```javascript
export const assertStorageMutationAllowed = async (options = {}) => {
  if (options && options.bypassQuiescenceBarrier === true) return;
  try {
    const { isQuiescenceActive, isMutationAdmissionClosed } = await import(
      '../middleware/quiescenceGate.js'
    );
    // 1. Check mutation admission gate
    if (typeof isMutationAdmissionClosed === 'function' && isMutationAdmissionClosed()) {
      const err = new Error('Storage mutation rejected: mutation admission is closed');
      err.code = 'MUTATION_ADMISSION_CLOSED';
      err.status = 503;
      err.statusCode = 503;
      throw err;
    }

    // 2. Check single-instance deployment lease
    const { isInstanceLeaseValid } = await import('./instanceLeaseService.js');
    if (typeof isInstanceLeaseValid === 'function' && !isInstanceLeaseValid()) {
      const err = new Error('Storage mutation rejected: instance deployment lease is invalid');
      err.code = 'INSTANCE_FENCED';
      err.status = 503;
      err.statusCode = 503;
      throw err;
    }

    // 3. Check quiescence state (DRAINING or QUIESCED)
    if (await isQuiescenceActive()) {
      const err = new Error('Storage mutation rejected: backup quiescence is active');
      err.code = 'BACKUP_QUIESCENCE_ACTIVE';
      err.status = 503;
      err.statusCode = 503;
      throw err;
    }
  } catch (err) {
    if (
      err.code === 'BACKUP_QUIESCENCE_ACTIVE' ||
      err.code === 'MUTATION_ADMISSION_CLOSED' ||
      err.code === 'INSTANCE_FENCED'
    ) {
      throw err;
    }
  }
};
```

### 2.3 Universal Mutation Tracking
All mutating operations in `StorageService.js` are wrapped in `trackStorageOperation`:
- `uploadFile`: Wrapped in `trackStorageOperation`
- `copyFile`: Wrapped in `trackStorageOperation`
- `deleteFile`: Wrapped in `trackStorageOperation`
- `deleteFiles`: Wrapped in `trackStorageOperation`

### 2.4 Background Worker Protection
1. **`prefixSweepService.js`:**
   - Evaluates `await assertStorageMutationAllowed(options)` prior to orphan deletion.
   - Wraps remote delete in `await trackStorageOperation(async () => { await this.storageAdapter.deleteFile(key, options); })`.
   - On detecting barrier errors (`BACKUP_QUIESCENCE_ACTIVE`, `MUTATION_ADMISSION_CLOSED`, `INSTANCE_FENCED`), immediately halts the sweep loop.
2. **`storageReconciliationService.js`:**
   - In `reconcilePut`: Evaluates `await assertStorageMutationAllowed(options)` and wraps remote S3 deletion in `trackStorageOperation`.
   - **Failed Deletion Quarantine:** If remote S3 deletion throws an error, the service does NOT mark the journal `COMPENSATED`. Instead, it updates the journal record to `AMBIGUOUS` with a 30-second future `quarantinedUntil` timestamp (`DELETE_FAILED_REQUARANTINED`), guaranteeing that unverified objects are never marked cleanly resolved.

---

## 3. Verification & Evidence

- **`Case 56` (`recoveryVerifier.test.js`):** Confirms `uploadFile`, `copyFile`, `deleteFile`, and `deleteFiles` reject mutations with `BACKUP_QUIESCENCE_ACTIVE` when quiescence is active.
- **`Case 66` (`recoveryVerifier.test.js`):** Confirms `StorageService` rejects mutations with `MUTATION_ADMISSION_CLOSED` (HTTP 503) when admission is closed.
- **`Case 67` (`recoveryVerifier.test.js`):** Confirms `StorageService` rejects mutations with `INSTANCE_FENCED` (HTTP 503) when deployment lease is invalid.
- **`KE-BARRIER-05` & `KE-SWEEP-05` (`coldStorageBarrierVerification.test.js`):** Confirms that completed deletions do not block drain, while active uncommitted staging additions block drain until cleanly resolved.
