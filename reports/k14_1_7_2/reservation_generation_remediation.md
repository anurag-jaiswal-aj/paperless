# Deliverable 4: `reservation_generation_remediation.md`
# Domain 1 Remediation: Reservation `barrierGeneration` Propagation & Retry Invalidation

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Vulnerability Diagnosis (K.14.1.7.1 Finding)

In K.14.1.7, `SubmissionReservationManager.acquire()` created reservations with `barrierGeneration: 0`, but omitted `barrierGeneration` from its return object. In `responseController.js:734`, `SubmissionReservationManager.markCommitting(leaseId, fenceToken, session)` was invoked with `expectedGeneration === null`.

Because `expectedGeneration` was omitted:
1. `markCommitting` skipped the predicate check on `barrierGeneration` in its MongoDB `findOneAndUpdate` query.
2. If MongoDB driver's internal transaction retry loop retried after a transient write conflict, or if a concurrent background sweeper (`sweepAbandonedReservations`) marked the reservation `abandoned`, the retried transaction could erroneously succeed, publishing uncommitted or abandoned data.
3. Furthermore, `sweepAbandonedReservations` Part 1 (`submissionReservationManager.js:871-886`) transitioned reservations to `abandoned` without incrementing `barrierGeneration`.

---

## 2. Implemented Remediation

### 2.1 Propagation from `acquire()`
In `server/src/utils/submissionReservationManager.js:130-136`:
```javascript
return {
  success: true,
  leaseId,
  fenceToken,
  barrierGeneration: 0,
  expiresAt,
  form: updatedForm
};
```

### 2.2 Invalidation Fencing in `responseController.js`
In `server/src/controllers/responseController.js:534` & `734-744`:
```javascript
const expectedGeneration = reservationResult.barrierGeneration;
...
// Step 2: Pre-commit fence: transition reservation from 'active' to 'committing'
const isCommitting = await SubmissionReservationManager.markCommitting(
  leaseId,
  fenceToken,
  session,
  undefined,
  expectedGeneration
);
if (!isCommitting) {
  const conflictErr = new Error('Form is currently being deleted');
  conflictErr.statusCode = 409;
  throw conflictErr;
}
```

### 2.3 Monotonic Generation Advancement on Sweeps
In `server/src/utils/submissionReservationManager.js:871-886`:
```javascript
const prev = await SubmissionReservation.findOneAndUpdate(
  {
    _id: doc._id,
    status: { $in: ['active', 'committing'] },
    expiresAt: { $lte: staleCutoff },
    $or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]
  },
  {
    $set: {
      status: 'abandoned',
      counterReleased: true,
      vacuumAt: null,
      updatedAt: new Date()
    },
    $inc: {
      barrierGeneration: 1
    }
  },
  { new: false }
).lean();
```

---

## 3. Mathematical & Empirical Proof

1. **Callback Retry Invalidation:** When a transaction callback executes `markCommitting(..., expectedGeneration: 0)` within `withRequiredTransaction`, any transaction retry after an external invalidation observes `barrierGeneration >= 1` in the database. The atomic CAS predicate `{ leaseId, fenceToken, status: 'active', barrierGeneration: 0 }` evaluates to false, returning `null`.
2. **Deterministic Abort:** Upon receiving `null`, `responseController.js` throws HTTP 409 Conflict, terminating the callback retry loop and guaranteeing zero zombie responses are published.
3. **Suite 2 Test Evidence:** Verified by `server/src/tests/causalFence/fenceConflict.test.js` (Tests 2.1 and 2.2 passing 100%).
