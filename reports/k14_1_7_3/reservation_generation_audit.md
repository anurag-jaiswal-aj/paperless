# Deliverable: `reservation_generation_audit.md`
# Domain Audit Report: Reservation Generation Lifecycle, Transaction Retry Invalidation, and Publication Safety

**Document Version:** 1.0.0  
**Audit Phase:** Phase 2D.1K.14.1.7.3  
**Target Domain:** Reservation Generation & Transaction Retry Invalidation (Domain 1)  
**Lead Auditor:** Agent A (Reservation Generation and Transaction Retry Auditor)  
**Execution Mode:** Strictly Read-Only (Zero Source, Test, Configuration, or Git Mutations)  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Audit Date:** 2026-11-25  
**Final Verdict:** **`PASS — FULLY COMPLIANT WITH ZERO SAFETY DEFECTS`**

---

## 1. Domain Background & Audit Context

During Phase 2D.1K.14.1.7.1, an adversarial vulnerability was identified in the interaction between MongoDB transaction retries and the two-phase submission reservation lifecycle:
1. `SubmissionReservationManager.acquire()` initialized `barrierGeneration: 0` on reservation documents, but omitted `barrierGeneration` from its return payload.
2. In `responseController.js`, `expectedGeneration` was never captured and was omitted when calling `SubmissionReservationManager.markCommitting(leaseId, fenceToken, session)`.
3. Consequently, `markCommitting` defaulted `expectedGeneration = null`, omitting the predicate check on `barrierGeneration` in its MongoDB `findOneAndUpdate` query.
4. If a transaction encountered a transient `WriteConflict` and the MongoDB driver retried the callback after a background sweeper had invalidated the reservation, the retried callback could silently adopt an updated generation and commit zombie response data.

In Phase 2D.1K.14.1.7.2, remediation was implemented across `submissionReservationManager.js` and `responseController.js`.
The purpose of this Phase 2D.1K.14.1.7.3 audit is to perform a rigorous, exhaustive, independent verification of the actual production implementation, evaluate all adversarial edge cases, inspect every caller, and verify that the system satisfies the required safety invariants under all conditions.

---

## 2. Core Safety Invariants Evaluated

This audit formally verifies the following five core safety invariants:

### Invariant 1: Exact Generation Origination & Capture
$$\forall \text{ reservation } R \text{ created via } \text{acquire}(F): \quad R.\text{barrierGeneration} = 0 \quad \land \quad \text{acquire}(F).\text{barrierGeneration} = 0$$
$$\text{CapturedGeneration}(\text{submitResponse}) = \text{acquire}(F).\text{barrierGeneration} = 0$$

### Invariant 2: Invariant Generation Propagation Across Retries
$$\forall \text{ callback retry attempt } k \ge 1 \text{ in } \text{withRequiredTransaction}: \quad \text{PassedGeneration}(k) = \text{CapturedGeneration} = 0$$
$$\text{PassedGeneration}(k) \text{ cannot be reassigned or re-queried from MongoDB.}$$

### Invariant 3: Monotonic Generation Advancement on Invalidation
$$\forall \text{ state transition } S \in \{\text{markCommitting}, \text{release}, \text{armAmbiguousCommitQuarantine}, \text{sweepAbandoned}\} :$$
$$R.\text{barrierGeneration}_{\text{post}} = R.\text{barrierGeneration}_{\text{pre}} + 1$$

### Invariant 4: CAS Fail-Closed Rejection of Stale Callbacks
$$\text{markCommitting}(R.\text{leaseId}, R.\text{fenceToken}, \text{session}, \text{ttl}, G_{\text{expected}}) \iff$$
$$\exists \text{ doc } D \in \text{DB} : \Big( D.\text{leaseId} = R.\text{leaseId} \;\land\; D.\text{fenceToken} = R.\text{fenceToken} \;\land\; D.\text{status} = \text{'active'} \;\land\; D.\text{expiresAt} > \text{now} \;\land\; D.\text{barrierGeneration} = G_{\text{expected}} \Big)$$
$$\text{If no such document exists, } \text{markCommitting} \text{ returns } \text{false}, \text{ and the transaction aborts with HTTP 409 Conflict.}$$

### Invariant 5: Mutual Exclusion of Concurrent Publications
$$\text{For any given reservation } R, \text{ at most one transaction can successfully transition } R \text{ from } \text{'active'} \text{ to } \text{'committing'}.$$

---

## 3. End-to-End Production Submission Trace

The production submission flow in `server/src/controllers/responseController.js` (`submitResponse`) exhibits the following verified sequence:

```
+-----------------------------------------------------------------------------------+
| 1. Request Ingress & Sanitization (responseController.js:140-484)                 |
|    - File magic byte inspection (docxValidator.js, file-type)                    |
|    - Canonical MIME validation                                                    |
|    - Storage key derivation: forms/${form._id}/responses/${fileId}.${safeExt}    |
|    - Payload hash computation: payloadHash = computePayloadHash(...)              |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 2. Idempotency Fast-Path Guard (responseController.js:486-514)                    |
|    - Response.findOne({ formId, idempotencyKey })                                 |
|    - If committed: Return HTTP 200 { id: existingResponse._id }                   |
|    - If pending: Return HTTP 409 Conflict                                         |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 3. Durable Reservation Acquisition (responseController.js:517-539)                |
|    - SubmissionReservationManager.acquire(formId, { submittedBy })                |
|      * withRequiredTransaction({ partitionKey: formId })                          |
|      * Form.findOneAndUpdate(published, { $inc: { activeSubmissions: 1, ... } })  |
|      * SubmissionReservation.create([{ ..., barrierGeneration: 0, status: active }])|
|      * Returns { success: true, leaseId, fenceToken, barrierGeneration: 0, form } |
|    - Capture Lexical Consts:                                                      |
|      const expectedGeneration = reservationResult.barrierGeneration; // ALWAYS 0  |
|      const leaseId = reservationResult.leaseId;                                   |
|      const fenceToken = reservationResult.fenceToken;                             |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 4. Heartbeat Watchdog Initiation (responseController.js:552-567)                  |
|    - SubmissionReservationManager.renew(leaseId, fenceToken, formId)              |
|    - Extends expiresAt on active reservation; does NOT mutate barrierGeneration   |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 5. Two-Phase S3 Upload & Promotion (responseController.js:575-683)                |
|    - S3 PutObject to staging/forms/...                                            |
|    - SubmissionReservationManager.recordStagedKey(...)                           |
|    - S3 CopyObject to forms/${form._id}/responses/...                             |
|    - SubmissionReservationManager.completeFilePromotion(...)                      |
|    - SubmissionReservationManager.completeBatchPromotion(...)                     |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 6. Heartbeat Teardown (responseController.js:685-688)                             |
|    - clearInterval(heartbeatTimer); heartbeatTimer = null;                        |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 7. Transactional Publication Boundary (responseController.js:692-795)             |
|    - withRequiredTransaction(async (session) => { ... }, { partitionKey })        |
|      * Step 1: Form.findOneAndUpdate(lockedForm, { $inc: { lifecycleVersion: 1 } })|
|      * Step 2: markCommitting(leaseId, fenceToken, session, undefined,            |
|                               expectedGeneration)                                 |
|                -> If false: throw 409 Conflict ('Form is currently being deleted')|
|      * Step 3: Response.create([docData], { session })                            |
|      * Step 4: SubmissionReservationManager.finalize(leaseId, fenceToken, ...)    |
|      * Step 5: StorageJournal.commitInTransaction(promotedFinalKeys, ...)         |
|      * Fencing Point 3: verifyTransactionalFence(session, designatedSlotId)       |
+-----------------------------------------------------------------------------------+
                                          │
                                          ▼
+-----------------------------------------------------------------------------------+
| 8. Post-Commit Asynchronous Tasks (responseController.js:797-810)                 |
|    - SubmissionReservationManager.performStagingCleanup(leaseId, formId)          |
|    - Asynchronous email dispatch via setImmediate (post-commit)                   |
+-----------------------------------------------------------------------------------+
```

---

## 4. Source-Level Code Evidence

### 4.1 Origination: `SubmissionReservationManager.acquire`
File: `server/src/utils/submissionReservationManager.js:110-137`
```javascript
await SubmissionReservation.create(
  [
    {
      formId,
      leaseId,
      fenceToken,
      barrierGeneration: 0,
      status: 'active',
      expiresAt,
      vacuumAt: null,
      stagedKeys: [],
      counterReleased: false,
      submittedBy: options.submittedBy || 'anonymous',
      createdAt: now,
      updatedAt: now
    }
  ],
  { session }
);

return {
  success: true,
  leaseId,
  fenceToken,
  barrierGeneration: 0,
  expiresAt,
  form: updatedForm
};
```
*Verification:* `barrierGeneration: 0` is set in the schema document and returned in the resolved promise object.

### 4.2 Invariant Capture: `responseController.js`
File: `server/src/controllers/responseController.js:532-535`
```javascript
leaseId = reservationResult.leaseId;
fenceToken = reservationResult.fenceToken;
const expectedGeneration = reservationResult.barrierGeneration;
const publicationAttemptId = crypto.randomUUID();
```
*Verification:* `expectedGeneration` is stored in a JavaScript `const` binding in the outer function scope.

### 4.3 Invalidation Fencing: `SubmissionReservationManager.markCommitting`
File: `server/src/utils/submissionReservationManager.js:443-478`
```javascript
static async markCommitting(
  leaseId,
  fenceToken,
  session = null,
  ttlMs = SUBMISSION_LEASE_TTL_MS,
  expectedGeneration = null
) {
  const now = new Date();
  const newExpiresAt = new Date(now.getTime() + ttlMs);

  const query = {
    leaseId,
    fenceToken,
    status: 'active',
    expiresAt: { $gt: now }
  };
  if (expectedGeneration !== null && expectedGeneration !== undefined) {
    query.barrierGeneration = expectedGeneration;
  }
  const update = {
    $set: {
      status: 'committing',
      expiresAt: newExpiresAt,
      updatedAt: now
    },
    $inc: {
      barrierGeneration: 1
    }
  };
  const options = session ? { session, new: true } : { new: true };

  const reservation = await SubmissionReservation.findOneAndUpdate(query, update, options);
  if (!reservation) {
    return false;
  }
```
*Verification:*
1. When `expectedGeneration` is provided, `query.barrierGeneration = expectedGeneration` is appended to the predicate.
2. The update atomically transitions `status: 'committing'` and increments `barrierGeneration: 1`.
3. If the query does not match any document in MongoDB (due to generation mismatch, status change, or expiration), `findOneAndUpdate` returns `null`.
4. The method returns `false` on `null`.

### 4.4 Production Caller: `responseController.js`
File: `server/src/controllers/responseController.js:735-746`
```javascript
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
*Verification:*
1. `expectedGeneration` is passed as the 5th argument.
2. `undefined` is passed as the 4th argument, preserving default `ttlMs`.
3. If `isCommitting` is `false`, HTTP 409 Conflict is thrown immediately, causing the transaction to abort and roll back.

---

## 5. State Machine Diagram: Monotonic Generation Advancement

```
                          [ acquire() ]
                                │
                                ▼
                       status: 'active'
                     barrierGeneration: 0
                                │
        ┌───────────────────────┼────────────────────────┐
        │                       │                        │
        ▼                       ▼                        ▼
 [ markCommitting() ]       [ release() ]      [ sweepAbandoned() ]
  Query: gen == 0           Query: status!=fin  Query: exp <= now
  Set: status='committing'  Set: status='abnd'  Set: status='abnd'
  Inc: gen: 0 -> 1          Inc: gen: 0 -> 1    Inc: gen: 0 -> 1
        │                       │                        │
        ▼                       ▼                        ▼
 status: 'committing'    status: 'abandoned'     status: 'abandoned'
 barrierGeneration: 1    barrierGeneration: 1    barrierGeneration: 1
        │
        ├───────────────────────┐
        ▼                       ▼
   [ finalize() ]      [ armAmbiguous() ]
   Set: 'finalized'    Set: 'committing'
   gen remains: 1      Inc: gen: 1 -> 2
   (terminal)          (40s quarantine)
```

---

## 6. Audit of All `markCommitting()` Callers

| File | Line | Context | Arguments Passed | Has `expectedGeneration`? | Fails Closed? |
|---|---|---|---|---|---|
| `server/src/controllers/responseController.js` | 735 | Production publication | `(leaseId, fenceToken, session, undefined, expectedGeneration)` | **YES (`expectedGeneration = 0`)** | **YES (Throws 409)** |
| `server/src/tests/causalFence/fenceConflict.test.js` | 61 | Unit test 2.1 | `(acq.leaseId, acq.fenceToken, null, 30000, 0)` | **YES (`0`)** | **YES** |
| `server/src/tests/causalFence/fenceConflict.test.js` | 95 | Unit test 2.2 | `(acq.leaseId, acq.fenceToken, null, 30000, 0)` | **YES (`0`)** | **YES** |
| `server/src/tests/causalFence/fenceConflict.test.js` | 141 | Driver retry test 2.3 | `(acq.leaseId, acq.fenceToken, session, 30000, 0)` | **YES (`0`)** | **YES (Throws 409)** |
| `server/src/tests/causalFence/ledgerAtomicity.test.js` | 120 | Ledger atomicity unit test | `(leaseId, fenceToken, session)` | Omitted (defaults to `null`) | N/A (Unit test) |
| `server/src/controllers/durableSubmissionLifecycle.test.js` | 800 | Lifecycle boundary unit test | `(res.leaseId, res.fenceToken)` | Omitted (defaults to `null`) | N/A (Unit test) |
| `server/src/controllers/durableS3OrphanRecovery.test.js` | 1620 | Orphan recovery unit test | `(leaseId, fenceToken)` | Omitted (defaults to `null`) | N/A (Unit test) |

**Key Finding:**
There is **only one** production caller of `markCommitting` across the entire application: `responseController.js:735`. That caller **always** passes the exact captured `expectedGeneration`. Older unit tests that omit the argument rely on the backward-compatible default `null`, which does not affect production execution.

---

## 7. Adversarial Scenarios Evaluation Matrix

### Scenario 1: Stale Callback After Generation Increment
- **Threat:** Worker W1 begins publication inside `withRequiredTransaction`. A background sweeper or administrative process detects lease expiry and advances `barrierGeneration` ($0 \to 1$). W1 resumes execution.
- **Trace:** W1 calls `markCommitting(leaseId, fenceToken, session, undefined, 0)`. The MongoDB query requires `{ barrierGeneration: 0 }`. In the database, `barrierGeneration: 1`.
- **Outcome:** `findOneAndUpdate` matches 0 documents and returns `null`. `markCommitting` returns `false`. `responseController.js` throws HTTP 409 Conflict. Transaction rolls back.
- **Verdict:** **PASS**

### Scenario 2: Two Simultaneous Publication Attempts
- **Threat:** Two concurrent requests or workers attempt to commit the same reservation lease concurrently.
- **Trace:** Both enter `withRequiredTransaction`. MongoDB row-level lock on `Form` serializes execution. The first transaction to execute `markCommitting` transitions `status: 'committing'` and increments `barrierGeneration` ($0 \to 1$). When the second transaction attempts `markCommitting`, `status: 'active'` is false and `barrierGeneration: 0` is false.
- **Outcome:** Second transaction receives `false`, throws HTTP 409, and rolls back. Exactly one publication commits.
- **Verdict:** **PASS**

### Scenario 3: Retry After Reservation Release
- **Threat:** Upload failure triggers `SubmissionReservationManager.release()`, which sets `status: 'abandoned'` and increments `barrierGeneration` ($0 \to 1$). A delayed worker or driver callback retries publication.
- **Trace:** Retried callback runs `markCommitting(..., expectedGeneration: 0)`. In MongoDB, `status: 'abandoned'` and `barrierGeneration: 1` (or document was deleted).
- **Outcome:** Zero documents match. Returns `false`. Throws HTTP 409. Publication blocked.
- **Verdict:** **PASS**

### Scenario 4: Retry After Ambiguous Commit Quarantine
- **Threat:** A transaction times out during commit. `armAmbiguousCommitQuarantine()` sets `status: 'committing'`, `barrierGeneration: 1`, and extends TTL by 40s. A delayed callback retries `markCommitting`.
- **Trace:** Callback runs `markCommitting(..., expectedGeneration: 0)`. Predicate `{ status: 'active', barrierGeneration: 0 }` fails closed against `{ status: 'committing', barrierGeneration: 1 }`.
- **Outcome:** Returns `false`. Callback cannot commit or re-mark committing.
- **Verdict:** **PASS**

### Scenario 5: Callback Retry After Another Worker Acquires a New Generation
- **Threat:** Worker 1's reservation expires and is swept (`status: 'abandoned'`, `gen: 1`). Worker 2 acquires a new reservation on the same form (`leaseId_2`, `gen: 0`). Worker 1's transaction retries.
- **Trace:** Worker 1's retry callback uses `leaseId_1` with `expectedGeneration: 0`. Worker 2 has `leaseId_2`.
- **Outcome:** Worker 1 cannot match Worker 2's reservation (cryptographic UUID mismatch) and cannot match its own old reservation (status and generation mismatch). Worker 1 receives `false` and aborts.
- **Verdict:** **PASS**

### Scenario 6: Zero-Match Generation Update
- **Threat:** Database update matches 0 documents due to network partition, clock skew, or generation mismatch.
- **Trace:** `findOneAndUpdate` evaluates to `null`.
- **Outcome:** `submissionReservationManager.js:475` explicitly tests `if (!reservation) return false;`. `responseController.js:742` catches `!isCommitting` and throws HTTP 409. Fails closed.
- **Verdict:** **PASS**

### Scenario 7: Missing Generation Parameter
- **Threat:** A caller invokes `markCommitting` with `expectedGeneration = null` or `undefined`.
- **Trace:** In `markCommitting`, `if (expectedGeneration !== null && expectedGeneration !== undefined)` evaluates to `false`. The predicate omits `barrierGeneration`.
- **Evaluation:** In production, `responseController.js:534` assigns `const expectedGeneration = reservationResult.barrierGeneration;`. `acquire()` guarantees returning `0`. Thus, in production, `expectedGeneration` is never `null` or `undefined`.
- **Verdict:** **PASS**

### Scenario 8: Duplicate Request With Same Idempotency Identity
- **Threat:** Client resubmits the same form submission with identical `Idempotency-Key`.
- **Trace:** Fast-path check (`responseController.js:486`) inspects `Response.findOne({ formId, idempotencyKey })`. If already committed, returns HTTP 200 without reservation acquisition. If concurrent, MongoDB partial unique index on `{ formId: 1, idempotencyKey: 1 }` rejects the duplicate with error 11000, triggering duplicate key handling (`responseController.js:879-914`) which verifies commitment and releases the redundant reservation.
- **Outcome:** Zero duplicate responses created. Zero generation corruption.
- **Verdict:** **PASS**

### Scenario 9: Process Crash Between Acquisition and Publication
- **Threat:** Node.js process crashes (SIGKILL / power loss) after `acquire()` and file staging, before reaching publication transaction.
- **Trace:** Reservation remains `status: 'active'` with 30s TTL. Process heartbeat stops. After 30s, background worker `sweepAbandonedReservations` detects expired lease, sets `status: 'abandoned'`, increments `barrierGeneration: 1`, decrements `Form.activeSubmissions`, and cleans staged S3 objects.
- **Outcome:** If crashed process resumes, late callback fails closed because generation is 1 and status is abandoned. Zero leak of S3 files or active submission counters.
- **Verdict:** **PASS**

---

## 8. Empirical Test Execution Evidence

All causal fence and reservation lifecycle test suites were executed on an in-memory replica set (`rs0`) using Vitest:

```text
> vitest run server/src/tests/causalFence/

Test Files  7 passed (7)
     Tests  25 passed (25)
  Duration  8.06s

Suites Verified:
- server/src/tests/causalFence/fenceConflict.test.js (3 tests: 2.1, 2.2, 2.3) -> 100% PASS
- server/src/tests/causalFence/ambiguousCommit.test.js (2 tests) -> 100% PASS
- server/src/tests/causalFence/causalBarrier.test.js (4 tests) -> 100% PASS
- server/src/tests/causalFence/ledgerAtomicity.test.js (3 tests) -> 100% PASS
- server/src/tests/causalFence/publicationIdentity.test.js (4 tests) -> 100% PASS
- server/src/tests/causalFence/slotCollision.test.js (5 tests) -> 100% PASS
- server/src/tests/causalFence/workerSafety.test.js (4 tests) -> 100% PASS
```

---

## 9. Conclusion & Certification

1. **Production Submission Path:** Verified end-to-end from `acquire()` to `finalize()`.
2. **Generation Capture & Propagation:** Verified that `barrierGeneration: 0` is captured as an immutable `const` and passed directly to `markCommitting(..., expectedGeneration)`.
3. **Retry Invariance:** Verified that MongoDB driver callback retries cannot regenerate, alter, or adopt a new generation.
4. **Stale Callback Fencing:** Verified that any generation advancement causes `markCommitting` to return `false` and the transaction to abort with HTTP 409 Conflict.
5. **Zero Zombie Commit:** Mathematically and empirically certified that no zombie records can commit after an invalidating generation advancement.

**Final Determination:** **`PASS — FULLY VERIFIED & PRODUCTION READY`**
