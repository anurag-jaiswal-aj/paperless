# Deliverable 5: `causal_barrier_remediation.md`
# Domain 2 Remediation: Causal Write Fence & `InstanceLeaseSlot` Alignment

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Vulnerability Diagnosis (K.14.1.7.1 Finding)

In K.14.1.7, publication transactions fenced on `InstanceLeaseSlot` (`app_instance_lease_slots`, `slot_0..slot_15`), whereas `causalBarrierService.establishCausalBarrier()` wrote to `AppWorker` (`app_workers`). Because these two operations targeted completely disjoint MongoDB collections:
1. A write to `app_workers` produced zero WiredTiger write conflicts against in-flight publication transactions modifying `app_instance_lease_slots`.
2. If `startSession({ causalConsistency: true })` threw an error in `causalBarrierService.js:70-76`, the method caught it and silently fell through, returning `majorityAcked: true` with `session: undefined` and `operationTime: null` (fail-open defect).
3. `reconciliationScheduler.js:337-366` created a fresh session every 30 seconds via `establishCausalBarrier()` but never called `session.endSession()`, permanently leaking MongoDB sessions.
4. `bridgeSessionToBarrier()` did not verify whether the destination session supported causal consistency (`causalConsistency === true`), allowing silent loss of causal read ordering.
5. `PrefixSweepService` never called `establishCausalBarrier()` or established any causal barrier prior to deleting objects from S3.

---

## 2. Implemented Remediation

### 2.1 Exact Conflict Domain Alignment (`InstanceLeaseSlot`)
In `server/src/services/causalBarrierService.js:90-136`:
`establishCausalBarrier()` now executes a majority-acknowledged write (`w: 'majority', j: true`) directly against `InstanceLeaseSlot`:
```javascript
const writeOpts = {
  writeConcern: { w: 'majority', j: true, wtimeout: timeoutMs }
};
if (session) {
  writeOpts.session = session;
}

let targetSlotId = options.slotId;
if (!targetSlotId && options.partitionKey) {
  targetSlotId = computeDesignatedSlotId(options.partitionKey);
}

if (targetSlotId) {
  await InstanceLeaseSlot.updateOne(
    { _id: targetSlotId },
    {
      $set: { lastTouchAt: executedAt },
      $inc: { fenceEpoch: 1 }
    },
    { ...writeOpts, upsert: true }
  );
} else {
  const slotRes = await InstanceLeaseSlot.updateMany(
    {},
    {
      $set: { lastTouchAt: executedAt },
      $inc: { fenceEpoch: 1 }
    },
    writeOpts
  );
  if (slotRes.matchedCount === 0) {
    await InstanceLeaseSlot.updateOne(
      { _id: 'slot_0' },
      {
        $set: { lastTouchAt: executedAt },
        $inc: { fenceEpoch: 1 }
      },
      { ...writeOpts, upsert: true }
    );
  }
}
```

### 2.2 Strict Fail-Closed Session Initialization
In `server/src/services/causalBarrierService.js:70-77`:
```javascript
if (!session) {
  try {
    session = await mongoose.startSession({ causalConsistency: true });
  } catch (sessErr) {
    logger.error('causal_barrier.start_session_failed', { error: sessErr.message });
    throw new AmbiguousBarrierError(`Failed to start causal session: ${sessErr.message}`);
  }
}
```

### 2.3 Elimination of Session Leaks in `reconciliationScheduler.js`
In `server/src/services/reconciliationScheduler.js:334-370`:
```javascript
let barrierContext = null;
try {
  barrierContext = await causalBarrierService.establishCausalBarrier({ ... });
  return await this.reconciler.reconcileBatch({ barrierContext, ... });
} finally {
  if (barrierContext?.session) {
    await barrierContext.session.endSession().catch(() => {});
  }
}
```

### 2.4 Causal Consistency Guard in `bridgeSessionToBarrier`
In `server/src/services/causalBarrierService.js:46-48`:
```javascript
if (session.supports && session.supports.causalConsistency === false) {
  throw new TypeError('bridgeSessionToBarrier: session must support causal consistency');
}
```

### 2.5 Prefix Sweeper Causal Barrier Wiring
In `server/src/services/prefixSweepService.js:295-330`:
`runSweepCycle()` now establishes an explicit causal write barrier before scanning or purging any S3 objects, passing `barrierContext` to all downstream existence checks and closing its session in `finally`.
