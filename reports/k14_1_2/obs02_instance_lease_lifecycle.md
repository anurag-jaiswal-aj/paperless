# Phase 2D.1K.14.1.2 — Finding OBS-2: Instance Lease Identity Lifecycle

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-2** identified a critical lifecycle mismatch concerning `BackupLease.activeInstanceId`:

1. **Lease Acquisition Side-Effect:** When a Paperless server instance boots and acquires its single-instance deployment lease (`instanceLeaseService.js:acquireInstanceLease()`), lines 427–438 execute an atomic update on `BackupLease`:
   ```javascript
   await BackupLease.findOneAndUpdate(
     { _id: 'singleton', status: 'NORMAL' },
     {
       $inc: { version: 1, admissionEpoch: 1 },
       $set: { lastInstanceAdmissionAt: now, activeInstanceId: instanceId }
     },
     { session: takeoverSession, new: true }
   );
   ```
2. **Missing Lease Release Update:** When the instance gracefully shuts down (`instanceLeaseService.js:releaseInstanceLease()`, lines 741–794), the code updated `InstanceLease` and `InstanceLeaseSlot` to `RELEASED`, but **completely omitted updating `BackupLease`**!
3. **Verifier Stage C Blockade:** In `recoveryVerifier.js:624`, the verifier checks:
   ```javascript
   if (bl.activeInstanceId !== null && bl.activeInstanceId !== undefined) {
     addFailure(
       DIAGNOSTIC_CODES.ACTIVE_INSTANCE_DETECTED,
       `BackupLease indicates active application instance "${bl.activeInstanceId}" was running during quiescence`
     );
   }
   ```
   Because `releaseInstanceLease()` never cleared `BackupLease.activeInstanceId`, an authentic backup taken after a graceful instance shutdown contained the lingering `activeInstanceId`, causing the verifier to fail closed with `ACTIVE_INSTANCE_DETECTED`.

---

## 2. Concurrency Safety Properties & Race Conditions

Blindly clearing `BackupLease.activeInstanceId = null` on release is dangerous if applied unconditionally. The implementation must satisfy two formal safety properties:

- **Safety Property 1 (Self-Identity Clearance):** An instance may ONLY clear `activeInstanceId` if the field currently matches its own `instanceId`.
- **Safety Property 2 (Takeover Non-Corruption):** If instance $A$ stalls, experiences partition or leases expires, and instance $B$ legitimately takes over leadership, a late shutdown execution from instance $A$ must **never stomp** instance $B$'s active registration.

---

## 3. Implemented Remediation

### 3.1 CAS Release in `instanceLeaseService.js`
In `server/src/services/instanceLeaseService.js:releaseInstanceLease()` (lines 770–792), an atomic Compare-And-Swap (CAS) update on `BackupLease` was introduced:

```javascript
// server/src/services/instanceLeaseService.js:774-793
const BackupLease =
  mongoose.models.BackupLease ||
  (mongoose.modelNames().includes('BackupLease') ? mongoose.model('BackupLease') : null);
if (BackupLease) {
  try {
    await BackupLease.findOneAndUpdate(
      {
        _id: 'singleton',
        activeInstanceId: instanceId // CAS Predicate: strictly match own instance ID
      },
      {
        $set: { activeInstanceId: null },
        $inc: { version: 1 }
      }
    );
  } catch (backupLeaseErr) {
    logger.warn('Failed to clear BackupLease.activeInstanceId during instance release', {
      event: 'instance_lease.clear_backup_lease_warning',
      instanceId,
      error: backupLeaseErr.message
    });
  }
}
```

If instance $B$ has already taken over, the predicate `{ activeInstanceId: instanceId }` evaluates to false, leaving instance $B$'s identity untouched.

### 3.2 Quiescence Acquisition Reconciliation (`quiescenceService.js`)
In `server/src/services/quiescenceService.js:acquire()` (lines 463–480, 538–542), during quiescence acquisition:
1. `numActiveInstances = await InstanceLease.countDocuments({ status: 'ACTIVE', expiresAt: { $gt: now } })`.
2. If `numActiveInstances > 1`, acquisition is rejected with `MULTIPLE_INSTANCES_ACTIVE`.
3. If `numActiveInstances === 0`, `update.$set.activeInstanceId = null` is explicitly included in the atomic lease update, reconciling any lingering stale state from an ungraceful crash.

---

## 4. Test Evidence & Verification

| Test Suite / Case | Target Verification | Result |
| :--- | :--- | :--- |
| **Case 31 (`recoveryVerifier.test.js`)** | Verifier detects and rejects non-null `activeInstanceId` with `ACTIVE_INSTANCE_DETECTED` | `PASS` |
| **Case 1 (`recoveryVerifier.test.js`)** | Verifier admits valid backup with `activeInstanceId: null` with `PASS` | `PASS` |
| **F5-04 (`quiescenceClosureK1402.test.js`)** | Multiple active instances reject quiescence acquisition with `MULTIPLE_INSTANCES_ACTIVE` | `PASS` |
| **TS-IO-06 (`quiescenceInstanceFencing.test.js`)** | Fenced/stale instance does not delete replacement lease or stomp identity on shutdown | `PASS` |

OBS-2 is closed and verified across concurrency, failover, and verification gates.
