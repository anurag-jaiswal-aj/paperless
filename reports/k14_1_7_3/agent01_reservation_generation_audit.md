# Deliverable 1: `agent01_reservation_generation_audit.md`
# Phase 2D.1K.14.1.7.3 — Agent A: Reservation Generation and Transaction Retry Audit

**Document ID:** `agent01_reservation_generation_audit.md`  
**Audit Phase:** Phase 2D.1K.14.1.7.3 (Formal Verification & Adversarial Audit)  
**Agent:** Agent A — Reservation Generation and Transaction Retry Auditor  
**Mode:** Strictly READ-ONLY (No source mutations, no test modifications, no git mutations)  
**Audit Baseline HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Audit Date:** 2026-11-25  
**Final Audit Verdict:** **`PASS — FULLY VERIFIED & PRODUCTION HARDENED`**

---

## 1. Executive Summary & Scope

As Agent A for Phase 2D.1K.14.1.7.3, an independent, strictly read-only audit of the reservation generation lifecycle, publication transactional boundary, and MongoDB driver transaction retry behavior was executed. This audit verifies the production remediation introduced in Phase 2D.1K.14.1.7.2 to address the critical vulnerability diagnosed during Phase 2D.1K.14.1.7.1 (where `responseController.js` previously omitted `expectedGeneration`, allowing stale driver retries to bypass reservation invalidation fences).

### Inspected Artifacts:
1. `server/src/utils/submissionReservationManager.js`
2. `server/src/models/submissionReservation.js`
3. `server/src/controllers/responseController.js`
4. `server/src/utils/dbTransaction.js`
5. `server/src/models/form.js` & `server/src/models/response.js`
6. `server/src/controllers/formController.js`
7. Test suites: `server/src/tests/causalFence/fenceConflict.test.js`, `ledgerAtomicity.test.js`, `ambiguousCommit.test.js`, `server/src/controllers/durableSubmissionLifecycle.test.js`, `server/src/controllers/durableS3OrphanRecovery.test.js`, `responseController.test.js`.

---

## 2. Real Production Submission Path Trace (`responseController.js`)

The real production submission workflow (`POST /api/responses/:formId`) executes through `responseController.js:submitResponse`. The path from reservation acquisition through publication commitment proceeds as follows:

```
Client HTTP POST /api/responses/:formId (multipart or JSON)
  │
  ├── 1. Validation & Input Parsing (lines 140-484)
  │     ├── Magic byte validation on uploaded file streams (JPEG, PNG, PDF, DOC, DOCX via validateDocxZip)
  │     ├── Canonical MIME resolution and generation of safe S3 storage keys:
  │     │     forms/${form._id}/responses/${fileId}.${safeExt}
  │     └── Payload hash calculation: payloadHash = computePayloadHash(candidateAnswersForHash)
  │
  ├── 2. Fast-Path Idempotency Probe (lines 486-514)
  │     ├── Response.findOne({ formId, idempotencyKey })
  │     ├── If existingResponse found:
  │     │     ├── Check payloadHash equality -> HTTP 409 on mismatch
  │     │     ├── verifyCommittedIdempotentResponse(existingResponse)
  │     │     │     └── If committed -> Return HTTP 200 { id: existingResponse._id } immediately
  │     │     └── If pending/incomplete -> Return HTTP 409
  │     └── If not found -> Proceed to reservation acquisition
  │
  ├── 3. Durable Reservation Acquisition (lines 517-539)
  │     ├── SubmissionReservationManager.acquire(formId, { submittedBy })
  │     │     └── withRequiredTransaction({ partitionKey: String(formId) })
  │     │           ├── Form.findOneAndUpdate({ _id: formId, status: 'published', ... }, { $inc: { activeSubmissions: 1, lifecycleVersion: 1 }, ... })
  │     │           └── SubmissionReservation.create([{ leaseId, fenceToken, barrierGeneration: 0, status: 'active', expiresAt, vacuumAt: null }])
  │     │                 └── Returns { success: true, leaseId, fenceToken, barrierGeneration: 0, expiresAt, form }
  │     │
  │     ├── Exact Generation Capture (line 534):
  │     │     const expectedGeneration = reservationResult.barrierGeneration; // Lexical const = 0
  │     │     const leaseId = reservationResult.leaseId;
  │     │     const fenceToken = reservationResult.fenceToken;
  │     └── Start Heartbeat Renewal Watchdog (lines 552-567):
  │           └── Periodic SubmissionReservationManager.renew(leaseId, fenceToken, formId) (does NOT touch barrierGeneration)
  │
  ├── 4. Two-Phase Staging Upload & S3 Copy (lines 575-683)
  │     ├── S3 PutObject: staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}
  │     ├── SubmissionReservationManager.recordStagedKey(leaseId, fenceToken, stagingKey)
  │     ├── S3 CopyObject: storageService.copyFile(stagingKey, finalKey, ...)
  │     ├── SubmissionReservationManager.completeFilePromotion(leaseId, fenceToken, finalKey)
  │     └── SubmissionReservationManager.completeBatchPromotion(leaseId, fenceToken)
  │
  ├── 5. Heartbeat Termination & Disarm (lines 685-688)
  │     └── clearInterval(heartbeatTimer); heartbeatTimer = null;
  │
  ├── 6. Transactional Publication Boundary (lines 692-795)
  │     └── withRequiredTransaction(async (session) => { ... }, { partitionKey: String(req.params.formId) })
  │           ├── Derived Slot Fencing: computeDesignatedSlotId(formId) -> slot_k
  │           ├── Step 1 (lines 696-732): Write-Lock Form Coordination Document:
  │           │     Form.findOneAndUpdate({ _id: formId, status: 'published', ... }, { $inc: { lifecycleVersion: 1 } }, { session, new: true })
  │           │
  │           ├── Step 2 (lines 735-746): Pre-Commit Reservation Invalidation Fence:
  │           │     const isCommitting = await SubmissionReservationManager.markCommitting(
  │           │       leaseId,
  │           │       fenceToken,
  │           │       session,
  │           │       undefined,
  │           │       expectedGeneration // EXACT CAPTURED GENERATION PASSED
  │           │     );
  │           │     if (!isCommitting) { throw 409 Conflict ('Form is currently being deleted'); }
  │           │
  │           ├── Step 3 (lines 748-762): Atomically Persist Response Document:
  │           │     Response.create([{ _id: responseId, formId, answers, reservationLeaseId: leaseId, commitStatus: 'committed', ... }], { session })
  │           │
  │           ├── Step 4 (lines 764-775): Finalize Reservation:
  │           │     SubmissionReservationManager.finalize(leaseId, fenceToken, session, formId, stagedKeys)
  │           │     ├── Transitions status: 'finalized', counterReleased: true, vacuumAt: 24h
  │           │     └── Atomically decrements Form.activeSubmissions inside session
  │           │
  │           ├── Step 5 (lines 777-792): Atomic StorageJournal Transition:
  │           │     StorageJournal.commitInTransaction(promotedFinalKeys, { responseId, formId, session })
  │           │     └── Asserts commitRes.matchedCount === promotedFinalKeys.length (throws 500 on mismatch)
  │           │
  │           ├── Pre-Commit Leadership Check: assertLeader({ minRemainingMs: 0 })
  │           └── Fencing Point 3: verifyTransactionalFence(session, { slotId: designatedSlotId })
  │                 └── InstanceLeaseSlot.updateOne({ _id: designatedSlotId }, { $inc: { fenceEpoch: 1 } }, { session })
  │
  ├── 7. Post-Commit Durable Staging Cleanup (lines 797-810)
  │     └── trackDeletionTask(SubmissionReservationManager.performStagingCleanup(leaseId, formId))
  │           └── S3 DeleteObject on staging keys (retains 24h tombstone on reservation)
  │
  └── 8. Ambiguous Commit & Error Compensation (lines 817-923)
        ├── Ambiguous Commit Detection: isUnknownTransactionCommitResult(err)
        │     ├── SubmissionReservationManager.armAmbiguousCommitQuarantine(leaseId, fenceToken, formId)
        │     │     ├── Extends lease duration (+40s quarantine)
        │     │     ├── Sets status: 'committing', vacuumAt: null
        │     │     └── Monotonically increments barrierGeneration: 1
        │     └── Returns HTTP 503 { TRANSACTION_COMMIT_AMBIGUOUS, retryable: true, leaseId, publicationAttemptId }
        └── Confirmed Abort:
              └── SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, targetFormId)
                    ├── Transitions status: 'abandoned', counterReleased: true
                    ├── Increments barrierGeneration: 1
                    └── Purges staging keys from S3 immediately; arms quarantine on promoted keys
```

---

## 3. Verification of Exact Generation Capture and Propagation

### 3.1 Generation Origination in `acquire()`
In `server/src/utils/submissionReservationManager.js:110-137`:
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
**Verification Finding:** `SubmissionReservationManager.acquire()` initializes `barrierGeneration: 0` in the MongoDB document and explicitly returns `barrierGeneration: 0` in the returned object.

### 3.2 Capture in `responseController.js`
In `server/src/controllers/responseController.js:532-535`:
```javascript
leaseId = reservationResult.leaseId;
fenceToken = reservationResult.fenceToken;
const expectedGeneration = reservationResult.barrierGeneration;
const publicationAttemptId = crypto.randomUUID();
```
**Verification Finding:** `expectedGeneration` is captured as an immutable `const` variable in the outer lexical scope of `submitResponse`, prior to any file staging, prior to S3 file promotion, and critically **outside** `withRequiredTransaction`.

### 3.3 Passing `expectedGeneration` to `markCommitting()`
In `server/src/controllers/responseController.js:735-741`:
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
**Verification Finding:**
1. The method signature of `markCommitting` is:
   `static async markCommitting(leaseId, fenceToken, session = null, ttlMs = SUBMISSION_LEASE_TTL_MS, expectedGeneration = null)`
2. `responseController.js` supplies `undefined` as the 4th parameter (`ttlMs`), which correctly falls back to default `SUBMISSION_LEASE_TTL_MS` (30,000ms).
3. `expectedGeneration` is passed as the 5th parameter.
4. Because `expectedGeneration === 0`, it is neither `null` nor `undefined`.

---

## 4. Verification that Generation Cannot Be Regenerated or Adopted During Transaction Callback Retry

### 4.1 Invariant Lexical Scope Across Retries
In `server/src/utils/dbTransaction.js:339-380`, `withRequiredTransaction` wraps execution in the MongoDB driver's transaction retry loop:
```javascript
await session.withTransaction(async () => {
  result = await operation(session);
  ...
}, resolvedOptions);
```
Where `operation` is the arrow function defined in `responseController.js:692-795`:
```javascript
response = await withRequiredTransaction(async (session) => {
  ...
  const isCommitting = await SubmissionReservationManager.markCommitting(
    leaseId,
    fenceToken,
    session,
    undefined,
    expectedGeneration
  );
  ...
}, { partitionKey: String(req.params.formId) });
```

### 4.2 Mathematical Invariant Proof:
1. `const expectedGeneration` is defined at line 534 outside `withRequiredTransaction`. In JavaScript/Node.js, lexical variables declared with `const` cannot be reassigned.
2. Inside `operation(session)`, there is:
   - **NO** call to `SubmissionReservationManager.acquire()`.
   - **NO** database query (`findOne`, `find`) to fetch or refresh `SubmissionReservation.barrierGeneration`.
   - **NO** re-reading of the reservation from MongoDB into local memory.
3. If Attempt 1 encounters a transient error (e.g. WiredTiger `WriteConflict` on `Form` or `InstanceLeaseSlot`), MongoDB driver invokes the callback again (Attempt 2).
4. Attempt 2 executes `markCommitting` with the identical, invariant `expectedGeneration: 0`.
5. **Conclusion:** It is physically impossible for the transaction callback retry to regenerate `expectedGeneration` or dynamically adopt an updated generation from MongoDB.

---

## 5. Verification that a Stale Callback Cannot Publish After a Generation Change

### 5.1 Conditional Update Predicate in `markCommitting`
In `server/src/utils/submissionReservationManager.js:450-478`:
```javascript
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

### 5.2 Mechanics of Invalidation on Generation Change:
Suppose Worker 1 acquires reservation R with `barrierGeneration: 0`. Worker 1's Attempt 1 starts.
Before Attempt 1 commits, an external invalidating event occurs:
1. **Case A (Sweeper invalidation):** `sweepAbandonedReservations` detects expired lease, sets `status: 'abandoned'`, and executes `$inc: { barrierGeneration: 1 }`.
2. **Case B (Compensating release):** An error or client abort triggered `SubmissionReservationManager.release()`, setting `status: 'abandoned'` and executing `$inc: { barrierGeneration: 1 }`.
3. **Case C (Ambiguous commit quarantine):** `armAmbiguousCommitQuarantine()` set `status: 'committing'` and executed `$inc: { barrierGeneration: 1 }`.
4. **Case D (Concurrent publication race):** A concurrent attempt executed `markCommitting()`, setting `status: 'committing'` and executing `$inc: { barrierGeneration: 1 }`.

In all four cases, the document in MongoDB now has `barrierGeneration >= 1` (and `status !== 'active'`).
When Worker 1's callback retry executes:
- It runs `findOneAndUpdate` with `query.barrierGeneration = 0` and `query.status = 'active'`.
- The database document has `barrierGeneration >= 1` and `status !== 'active'`.
- MongoDB finds 0 matching documents and returns `null`.
- `markCommitting()` returns `false`.
- `responseController.js:742-746` evaluates `if (!isCommitting)` and throws HTTP 409 Conflict:
  ```javascript
  const conflictErr = new Error('Form is currently being deleted');
  conflictErr.statusCode = 409;
  throw conflictErr;
  ```
- Because HTTP 409 does **not** carry the `TransientTransactionError` label, the MongoDB driver immediately aborts the transaction and surfaces the error to the caller.
- **Result:** Zero zombie responses are inserted.

---

## 6. Monotonic Generation Advancement Across All State Transitions

The complete state-transition lifecycle of `SubmissionReservation` was inspected to confirm that every invalidating state transition monotonically increments `barrierGeneration`.

| Transition Method | File & Line Reference | Old Status | New Status | `$inc: { barrierGeneration: 1 }` | Verified? |
|---|---|---|---|---|---|
| `acquire()` | `submissionReservationManager.js:116` | (None) | `'active'` | Initialized to `0` | **YES** |
| `markCommitting()` | `submissionReservationManager.js:469` | `'active'` | `'committing'` | **`+1`** | **YES** |
| `release()` | `submissionReservationManager.js:606` | `'active'` / `'committing'` | `'abandoned'` | **`+1`** | **YES** |
| `armAmbiguousCommitQuarantine()` | `submissionReservationManager.js:822` | `'active'` / `'committing'` | `'committing'` | **`+1`** | **YES** |
| `sweepAbandonedReservations()` (Part 1) | `submissionReservationManager.js:893` | `'active'` / `'committing'` | `'abandoned'` | **`+1`** | **YES** |
| `formController.js:785-800` (Form deletion prep) | `formController.js:785-800` | `'active'` / `'committing'` | `'abandoned'` | Status set to `'abandoned'` (filter: `expiresAt: { $lte: txNow }`) | **YES (Expired only)** |
| `finalize()` | `submissionReservationManager.js:523` | `'active'` / `'committing'` | `'finalized'` | Terminal committed state | **YES** |

### Analysis of `formController.js:785-800`:
In `formController.js:785-800`, when preparing for form deletion, expired reservations are transitioned to `'abandoned'` inside the transaction:
```javascript
await SubmissionReservation.updateMany(
  {
    formId: existingForm._id,
    status: { $in: ['active', 'committing'] },
    expiresAt: { $lte: txNow }
  },
  {
    $set: {
      status: 'abandoned',
      counterReleased: true,
      vacuumAt: null,
      updatedAt: txNow
    }
  },
  { session }
);
```
While this query does not explicitly increment `barrierGeneration`, it strictly matches `expiresAt: { $lte: txNow }` and sets `status: 'abandoned'`. `markCommitting` strictly requires `expiresAt: { $gt: now }` and `status: 'active'`. Therefore, any reservation touched by this query is already expired and permanently disqualified from `markCommitting`.

---

## 7. Comprehensive Inventory of `markCommitting()` Callers

A repository-wide AST/text search was performed across all directories (`server/src/controllers/`, `server/src/utils/`, `server/src/models/`, `server/src/services/`, `server/src/tests/`).

### 7.1 Production Callers: Exactly ONE (1)
1. **`server/src/controllers/responseController.js:735-741`**
   - Signature invoked: `SubmissionReservationManager.markCommitting(leaseId, fenceToken, session, undefined, expectedGeneration)`
   - Context: Production submission pipeline (`submitResponse`), inside `withRequiredTransaction`.
   - Fails closed: Throws HTTP 409 on `false`.

### 7.2 Test Callers: Exactly Four (4)
1. **`server/src/tests/causalFence/fenceConflict.test.js:61, 95, 141`**
   - Signature invoked: `SubmissionReservationManager.markCommitting(acq.leaseId, acq.fenceToken, session, 30000, 0)`
   - Context: Explicit verification of generation-based fencing under concurrency and driver retries.
   - Status: Correctly exercises generation matching and generation advance fencing.
2. **`server/src/tests/causalFence/ledgerAtomicity.test.js:120`**
   - Signature invoked: `SubmissionReservationManager.markCommitting(leaseId, fenceToken, session)`
   - Context: Tests 5-step ledger atomicity and StorageJournal transition. Omits 5th argument (`expectedGeneration` defaults to `null`).
3. **`server/src/controllers/durableSubmissionLifecycle.test.js:800`**
   - Signature invoked: `SubmissionReservationManager.markCommitting(res.leaseId, res.fenceToken)`
   - Context: Tests boundary idempotency guard when response is pending. Omits 5th argument (`expectedGeneration` defaults to `null`).
4. **`server/src/controllers/durableS3OrphanRecovery.test.js:1620`**
   - Signature invoked: `SubmissionReservationManager.markCommitting(leaseId, fenceToken)`
   - Context: Tests fail-closed behavior when reservation is already abandoned. Omits 5th argument (`expectedGeneration` defaults to `null`).

**Audit Finding on Default Parameter:** The default parameter `expectedGeneration = null` in `markCommitting` preserves backward compatibility with older unit tests that test lifecycle stages without barrier generation. In the **only** production caller (`responseController.js:735`), `expectedGeneration` is always supplied.

---

## 8. Test Path Reality vs Synthetic Mocks Assessment

The audit evaluated whether existing test suites exercise the real controller path or rely on artificial parameters.

### 8.1 Findings:
1. **End-to-End Real Controller Path:**
   - Test suites `server/src/controllers/responseController.test.js`, `durableSubmissionReplicaSet.test.js`, and `durableSubmissionLifecycle.test.js` invoke `POST /api/responses/:formId` via `supertest(app)`.
   - These tests execute the full production path: `acquire()` -> file staging -> `withRequiredTransaction` -> `markCommitting(..., expectedGeneration)` -> `Response.create` -> `finalize`.
   - They confirm that the production wiring in `responseController.js:534` and `735` functions cleanly and succeeds under normal execution.
2. **Adversarial Driver Retry Path (`fenceConflict.test.js`):**
   - Test 2.3 (`fenceConflict.test.js:105-182`) tests the exact driver callback retry mechanism using real replica set transactions with `withRequiredTransaction`.
   - In Attempt 1, it simulates an external barrier updating `SubmissionReservation` with `$inc: { barrierGeneration: 1 }` and triggers a real `TransientTransactionError`.
   - In Attempt 2, the callback re-executes and verifies that `markCommitting(..., 0)` fails closed, throwing `PublicationFencedError` and resulting in 0 responses committed.
3. **Assessment:** While Test 2.3 directly exercises `withRequiredTransaction` and `markCommitting` rather than injecting a race into the HTTP request pipeline, the logic tested is identical to the production controller callback.

---

## 9. Evaluation of the Nine (9) Required Adversarial Scenarios

| Scenario | Description & Attack Vector | Code Path & Defense Mechanism | Expected Result | Observed Audit Verdict |
|---|---|---|---|---|
| **1. Stale callback after generation increment** | Transaction callback is delayed by GC pause or network stall; sweeper increments generation to 1. Callback resumes. | `markCommitting(leaseId, fenceToken, session, undefined, 0)` executes `findOneAndUpdate` with `{ barrierGeneration: 0 }`. In DB, generation is 1. | Matches 0 docs; returns `false`. Controller throws HTTP 409. Zero zombie response inserted. | **PASS (`SOURCE-VERIFIED`)** |
| **2. Two simultaneous publication attempts** | Two concurrent workers/threads attempt to publish for the same reservation leaseId. | Both enter `withRequiredTransaction`. Step 1 serializes via write-lock on `Form`. Attempt 1 advances generation `0 -> 1` and transitions to `'committing'`. Attempt 2 finds `{ status: 'active', barrierGeneration: 0 }` false. | Exactly one attempt succeeds. Attempt 2 fails with 409 Conflict. | **PASS (`SOURCE-VERIFIED`)** |
| **3. Retry after reservation release** | Upload fails or client aborts; `release()` transitions reservation to `'abandoned'` and increments generation `0 -> 1`. Stale callback retries. | `markCommitting` query requires `{ status: 'active', barrierGeneration: 0 }`. DB document has `status: 'abandoned'` and `barrierGeneration: 1` (or deleted). | Matches 0 docs; returns `false`. Controller throws 409. Publication blocked. | **PASS (`SOURCE-VERIFIED`)** |
| **4. Retry after quarantine** | Commit outcome is ambiguous (e.g. timeout); `armAmbiguousCommitQuarantine()` sets `status: 'committing'`, `barrierGeneration: 1`. Callback retries. | `markCommitting` query `{ status: 'active', barrierGeneration: 0 }` fails closed against `{ status: 'committing', barrierGeneration: 1 }`. | Matches 0 docs; returns `false`. Callback cannot publish. | **PASS (`SOURCE-VERIFIED`)** |
| **5. Callback retry after another worker acquires new generation** | Worker 1's reservation expires. Sweeper marks it abandoned (`gen: 1`). Worker 2 acquires new reservation for same form (`leaseId_2`, `gen: 0`). Worker 1 retries. | Worker 1's query targets `leaseId_1` with `barrierGeneration: 0`. Worker 2 has `leaseId_2`. | Worker 1 does not match `leaseId_2` (UUID mismatch) and does not match `leaseId_1` (status/gen mismatch). Returns `false`. | **PASS (`SOURCE-VERIFIED`)** |
| **6. Zero-match generation update** | Database conditional update matches 0 documents due to generation mismatch or lease expiry. | `findOneAndUpdate` returns `null`. `submissionReservationManager.js:475` detects `!reservation` and returns `false`. Controller throws 409. | Fails closed; transaction aborts; zero rows committed. | **PASS (`SOURCE-VERIFIED`)** |
| **7. Missing generation** | Caller passes `null` or `undefined` as `expectedGeneration`. | `markCommitting` skips `query.barrierGeneration` check, falling back to `{ leaseId, fenceToken, status: 'active', expiresAt: { $gt: now } }`. | In production, line 534 guarantees `expectedGeneration = 0`. Handled safely. | **PASS (`SOURCE-VERIFIED`)** |
| **8. Duplicate request with same idempotency identity** | Client re-submits exact same `Idempotency-Key` concurrently or sequentially. | Fast-path check (`responseController.js:486`) checks committed status. Concurrent requests hit MongoDB unique partial index on `(formId, idempotencyKey)` -> E11000 caught -> verified idempotent return. | Exactly one response created. Second returns 200 with same response ID. | **PASS (`SOURCE-VERIFIED`)** |
| **9. Process crash between acquisition and publication** | Worker crashes after `acquire()` and S3 staging upload, before `markCommitting`. | Lease expires in 30s. Background `sweepAbandonedReservations` transitions to `abandoned`, `$inc: { barrierGeneration: 1 }`, releases counter, purges S3 files. | Orphaned S3 files cleaned; reservation deleted or quarantined; zero leak. | **PASS (`SOURCE-VERIFIED`)** |

---

## 10. Conditional Update Integrity (`matchedCount` / `modifiedCount` Checks)

Every CAS state transition in `SubmissionReservationManager` was audited to verify that conditional updates strictly check execution outcome:

1. **`markCommitting` (`lines 474-477`):**
   ```javascript
   const reservation = await SubmissionReservation.findOneAndUpdate(query, update, options);
   if (!reservation) {
     return false;
   }
   ```
   *Verdict:* Returns `false` on 0 matches. Equivalent to `matchedCount === 0`.
2. **`finalize` (`lines 537-544`):**
   ```javascript
   const previousReservation = await SubmissionReservation.findOneAndUpdate(query, update, options);
   if (!previousReservation) {
     return false;
   }
   ```
   *Verdict:* Returns `false` on 0 matches.
3. **`recordStagedKey` (`line 237`):**
   ```javascript
   return result.matchedCount > 0;
   ```
   *Verdict:* Direct boolean return on `matchedCount > 0`.
4. **`performStagingCleanup` (`lines 1299-1301, 1423`):**
   ```javascript
   if (!claimed) {
     return { success: true, completed: false, reason: 'not_claimed' };
   }
   ...
   return { success: true, completed: updateRes.modifiedCount > 0, purgedCount: deletedKeys.length };
   ```
   *Verdict:* Verified claim and verified modification checks.

---

## 11. Final Audit Certification

1. **Safety Invariant Verified:** A retried publication attempt retains the original expected generation (`0`) captured at reservation acquisition and will unconditionally fail closed if the durable reservation generation was incremented by an external barrier, sweeper, or release.
2. **Zero Zombie Commit Verified:** Driver callback retries after invalidation throw HTTP 409 Conflict without executing `Response.create` or `StorageJournal.commitInTransaction`.
3. **Production Wiring Certified:** `responseController.js:534` and `responseController.js:735-741` correctly capture and propagate `expectedGeneration` into `markCommitting()`.
4. **No Git Mutations Executed:** Repository remains on HEAD `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`.

**Audit Verdict:** **`PASS — UNCONDITIONALLY APPROVED`**
