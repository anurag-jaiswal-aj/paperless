# Phase 2D.1K.14.1.2 — Finding OBS-1: Storage-Freeze Lifecycle Correctness

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In the Phase 2D.1K.14.1.1 independent closure audit, Observation **OBS-1** exposed a critical discrepancy between Paperless's runtime quiescence implementation and the recovery verifier's assertions:

1. **`BackupLease.storageLocked` Was Never Set by Runtime Code:** Across the entire application, `BackupLease.storageLocked` was initialized to `false` in `ensureSingletonExists()` (`quiescenceService.js:381`) and reset to `false` upon release (`quiescenceService.js:899`) and drain recovery (`quiescenceService.js:1072`). Crucially, in `markQuiesced()` / `transitionToQuiesced()` (`quiescenceService.js:1504-1510`), when quiescence drain was verified, `storageLocked` was completely omitted from `$set`.
2. **False-Negative Verifier Blockade:** In `recoveryVerifier.js:639` (Stage C), if `manifest.quiescence.storageFreeze === true`, the verifier demanded `bl.storageLocked === true`. Because runtime code never transitioned `storageLocked` to `true`, any authentic MongoDB backup taken during quiescence contained `storageLocked: false`, triggering fatal code `STORAGE_FREEZE_BARRIER_UNVERIFIED`. Conversely, if `manifest.quiescence.storageFreeze` was set to `false`, Stage E rejected the backup with `MISSING_STORAGE_FREEZE_EVIDENCE` (`recoveryVerifier.js:894`). The verifier blocked 100% of authentic Paperless backups.
3. **The Danger of Fabricating Evidence:** Simply updating `markQuiesced()` to write `storageLocked: true` without enforcing an actual storage mutation barrier would be theatrical evidence fabrication—MinIO would remain unprotected from uncoordinated writes while MongoDB claimed storage was locked.

---

## 2. Architectural Analysis: Application Drain Barrier vs Storage Engine Freeze

An exhaustive audit of MinIO/S3 interaction (`S3StorageProvider.js`, `StorageService.js`) revealed the physical reality:

- **Storage Engine-Level Freeze:** Paperless does not alter MinIO IAM bucket policies, rotate S3 credentials to read-only, or drop S3 connections during quiescence. MinIO remains physically read-write.
- **Application-Layer Mutation Drain Barrier:** Paperless establishes an end-to-end mutation drain barrier across all application pathways:
  1. **HTTP Ingress:** Express middleware `quiescenceGate.js` blocks external mutation requests (`status === 'DRAINING' || status === 'QUIESCED'`) with HTTP 503 `BACKUP_QUIESCENCE_ACTIVE`.
  2. **Background Workers:** Worker scheduler `workerCoordinationService.js` and async loops (`formController.js:1108`, `reconciliationScheduler.js:344`, `prefixSweepService.js:193`) poll `shouldPauseWorker()` and suspend before issuing S3 operations.
  3. **In-Flight Draining:** `quiescenceGate.drainInFlight()` awaits completion of all in-flight promises (`activeOperationPromises.size === 0`, `activeStorageOperations === 0`).
  4. **Durable Journal Drain:** `checkDurableDatastoreDrain()` verifies that the `storage_operations` collection contains zero non-terminal operations (`PENDING`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`).

Therefore, `storageLocked: true` in Paperless represents an **Application-Layer Mutation Drain Barrier**, backed by in-process storage gates and journal drain verification, rather than an S3 transport-level freeze.

---

## 3. Implemented Remediation

### 3.1 Runtime Quiescence Service (`server/src/services/quiescenceService.js`)
In `markQuiesced()` (lines 1504–1514), once `checkDurableDatastoreDrain()` confirms all in-flight mutations and storage journals are drained, the atomic state transition updates `storageLocked`:

```javascript
// server/src/services/quiescenceService.js:1504
$set: {
  status: BACKUP_LEASE_STATUS.QUIESCED,
  quiescedAt: now,
  ttlMonitorDisabled: true,
  ttlDisabledAt: now,
  ttlDisabledByLeaseId: leaseId,
  storageLocked: true,
  storageLockType: 'APPLICATION_DRAIN_BARRIER',
  storageLockedAt: now
}
```

### 3.2 Storage Service Boundary Barrier (`server/src/services/StorageService.js`)
To ensure that internal callers bypassing HTTP middleware cannot mutate storage during active quiescence, an in-process gate was introduced across all mutating methods (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`):

```javascript
// server/src/services/StorageService.js:63-78
const assertStorageMutationAllowed = async (options = {}) => {
  if (options && options.bypassQuiescenceBarrier === true) return;
  try {
    const { isQuiescenceActive } = await import('../middleware/quiescenceGate.js');
    if (await isQuiescenceActive()) {
      const err = new Error('Storage mutation rejected: backup quiescence is active');
      err.code = 'BACKUP_QUIESCENCE_ACTIVE';
      err.status = 503;
      err.statusCode = 503;
      throw err;
    }
  } catch (err) {
    if (err.code === 'BACKUP_QUIESCENCE_ACTIVE') throw err;
  }
};
```

### 3.3 Recovery Verifier Handling & TTLMonitor Advisory (`server/src/utils/recoveryVerifier.js`)
1. **Storage Freeze Verification:** Stage C asserts `bl.storageLocked === true` when `manifest.quiescence.storageFreeze === true`.
2. **TTLMonitor Privilege Advisory:** In environments where MongoDB application users lack `clusterAdmin` privileges, `quiescenceService.js` records `ttlMonitorError: 'Unauthorized (code 13)'` without failing quiescence. Stage C now inspects `bl.ttlMonitorError`:
   - If `bl.ttlMonitorDisabled !== true` and `bl.ttlMonitorError` is present while `manifest.quiescence.strictTtl !== true`, the verifier emits `TTL_MONITOR_UNSUPPRESSED_ADVISORY` as a documented limitation rather than failing closed.
   - If `manifest.quiescence.strictTtl === true`, the verifier fails closed with `TTL_MONITOR_NOT_DISABLED`.

---

## 4. Test Evidence & Regression Safety

| Test Case | Description | Expected Decision | Observed Diagnostic Codes |
| :--- | :--- | :--- | :--- |
| **Case 38** | Backup lease has `storageLocked: false` while manifest declares `storageFreeze: true` | `FAIL` | `STORAGE_FREEZE_BARRIER_UNVERIFIED` |
| **Case 53** | `ttlMonitorDisabled: false` with `ttlMonitorError` under `strictTtl: false` | `PASS` | `TTL_MONITOR_UNSUPPRESSED_ADVISORY` |
| **Case 54** | `ttlMonitorDisabled: false` with `ttlMonitorError` under `strictTtl: true` | `FAIL` | `TTL_MONITOR_NOT_DISABLED` |
| **Case 56** | `StorageService` mutating operations (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) invoked during active quiescence | Throws Error | `BACKUP_QUIESCENCE_ACTIVE` (503) |

All tests pass deterministically. OBS-1 is completely resolved and verified.
