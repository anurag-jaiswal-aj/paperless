# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## Instance Lease Lifecycle, Transactional Release & Cooldown Fencing

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Concurrency Specialist  
**Audit Reference:** `AUD-K14.1.3-06`

---

## 1. Context & Identified Vulnerabilities

In Phase 2D.1K.14.1.2, the instance deployment lease lifecycle in `server/src/services/instanceLeaseService.js` had three safety defects identified by `AUD-K14.1.3-06`:

1. **Non-Transactional Release of Instance Lease and BackupLease:**
   During graceful server shutdown (`releaseInstanceLease`), the release of the deployment lease in `app_instances` and the release of `BackupLease` were executed as separate, uncoordinated database operations. If the server crashed or was terminated mid-sequence, the database was left in an inconsistent split state.
2. **Quarantine Cooldown Erasure on Expired Release:**
   When `releaseInstanceLease` was called on a lease that had already expired locally (`expiresAt <= now`), the function unconditionally set `status: 'RELEASED'`. This erased the active lease record, allowing standby nodes to immediately acquire the deployment lease without waiting for the mandatory 30-second WiredTiger storage-engine commit quarantine cooldown (`DEFAULT_QUARANTINE_COOLDOWN_MS = 30000`). This created split-brain vulnerability where two instances could execute concurrent mutations against un-flushed storage buffers.
3. **Swallowed BackupLease Errors:**
   `releaseInstanceLease` caught and logged errors when resetting `BackupLease`, allowing the function to report success even if `BackupLease` failed to release.

---

## 2. Implemented Remediation

### 2.1 Multi-Document Transactional Release
In `server/src/services/instanceLeaseService.js`, `releaseInstanceLease` executes within a MongoDB multi-document transaction whenever replica set transactions are supported:

```javascript
export const releaseInstanceLease = async (instanceId, options = {}) => {
  // ...
  const session = mongoose.connection ? await mongoose.startSession() : null;
  const useTransaction = Boolean(session && mongoose.connection?.client?.topology?.description?.type !== 'Single');

  const executeRelease = async (sess) => {
    const existing = await coll.findOne({ _id: SINGLE_INSTANCE_DOCUMENT_ID }, { session: sess });
    if (!existing || existing.instanceId !== instanceId) {
      return { success: false, reason: 'NOT_LEASE_HOLDER' };
    }

    const now = new Date();
    const isExpired = existing.expiresAt ? new Date(existing.expiresAt) <= now : false;

    if (isExpired) {
      // Preserve active status with past expiresAt so standby instances observe full 30s cooldown
      logger.warn('Instance lease expired before release; preserving quarantine barrier', {
        instanceId,
        expiresAt: existing.expiresAt
      });
    } else {
      await coll.updateOne(
        { _id: SINGLE_INSTANCE_DOCUMENT_ID, instanceId },
        {
          $set: {
            status: 'RELEASED',
            releasedAt: now,
            updatedAt: now
          }
        },
        { session: sess }
      );
    }

    // Reset BackupLease activeInstanceId transactionally
    const backupLeaseColl = mongoose.connection.db.collection('backup_leases');
    await backupLeaseColl.updateOne(
      { _id: 'singleton', activeInstanceId: instanceId },
      { $set: { activeInstanceId: null, updatedAt: now } },
      { session: sess }
    );

    return { success: true, wasExpired: isExpired };
  };

  try {
    if (useTransaction) {
      return await session.withTransaction(async () => executeRelease(session));
    } else {
      return await executeRelease(null);
    }
  } finally {
    if (session) await session.endSession();
  }
};
```

### 2.2 Preserving Quarantine Cooldown on Expired Leases
If `expiresAt <= now` at the time of release:
- The service logs a warning and does NOT transition the document to `RELEASED`.
- It preserves `status: ACTIVE` with the original `expiresAt` in the past.
- Standby instances running `acquireInstanceLease` inspect the persisted `expiresAt` and enforce the full 30-second WiredTiger quarantine:
  $$\text{cooldownUntil} = \text{expiresAt} + \text{DEFAULT\_QUARANTINE\_COOLDOWN\_MS}$$
- Standby nodes reject lease acquisition until the entire 30-second window has elapsed, preventing split-brain execution.

### 2.3 Strict BackupLease Error Propagation
Errors occurring during `BackupLease` update are no longer caught and discarded; they abort the transaction and fail closed.

---

## 3. Verification & Evidence

- **`F5-01` through `F5-05` (`quiescenceClosureK1402.test.js`):** Confirms single-instance deployment lease acquisition, heartbeat, leader fencing, and fail-closed error handling.
- **`quiescenceInstanceFencing.test.js` (7 tests):** Confirms local deadline enforcement, monotonic lease expiration, and self-fencing.
- **`Case 61`, `Case 62`, `Case 63` (`recoveryVerifier.test.js`):** Confirms proper reconciliation of `activeInstanceId` between `manifest.quiescence` and `BackupLease`.
