# Deliverable: agent03_publication_identity_and_reservation_safety.md

# Phase 2D.1K.14.1.7: Publication Identity & Reservation Safety Specification
**Document ID:** `agent03_publication_identity_and_reservation_safety.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Agent C (Publication Identity and Reservation Safety Specialist)  
**Recipient:** Lead Orchestrator (`1b4212fe-b633-4c98-82d3-9baa2a66cb72`)  
**Audit Baseline HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Execution Timestamp:** 2026-11-24T22:45:00+05:30  
**Status:** Complete Architectural Audit & Implementation Specification  

---

## 1. Executive Summary & Root-Cause Diagnosis

This investigation focused on two mission-critical vulnerabilities within the public submission publication boundary (`server/src/controllers/responseController.js:688-878`) and its lifecycle coordinator (`server/src/utils/submissionReservationManager.js`):

1. **Non-Deterministic Response ID Generation Across Callback Retries:**  
   Inside `session.withTransaction(async (session) => { ... })`, the document data object `docData` does not supply an `_id`. Mongoose’s schema layer invokes `new mongoose.Types.ObjectId()` upon each invocation of `Response.create([docData], { session })`. If the transaction aborts due to a `TransientTransactionError` (e.g. WiredTiger write conflict on `Form` or `InstanceLeaseSlot`), driver-level retries execute the callback again, instantiating a **new Response ID** on every retry. This breaks correlation with pre-transaction `StorageJournal` entries, audit trails, and distributed tracing.

2. **Destructive Cleanup and Reservation Corruption Under Ambiguous Commits:**  
   If `commitTransaction()` encounters a network drop, socket timeout, `wtimeout`, or returns an error labeled `UnknownTransactionCommitResult`, `withRequiredTransaction` throws out of `session.withTransaction`. In `responseController.js:819-831`, the controller observes `!persistenceCommitted` and blindly invokes `SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, targetFormId)`. This causes immediate catastrophic side-effects:
   - Staging S3 objects are deleted immediately.
   - If the transaction actually succeeded on the replica-set primary, the committed `Response` document is now permanently linked to a reservation marked `abandoned` or deleted via `deleteOne`.
   - On client retry with the same `idempotencyKey`, `verifyCommittedIdempotentResponse` checks `linkedReservation.status !== 'finalized'`, rejecting the legitimate response with a permanent `409 Conflict: Previous submission with this idempotency key is incomplete or no longer active`.
   - The original request returns a non-retryable `HTTP 500` instead of a retryable `HTTP 503 Service Unavailable`.

This document establishes the formal engineering design to eliminate both defects.

---

## 2. In-Depth Technical Inspection & Vulnerability Analysis

### 2.1 Mongoose & MongoDB Driver Transaction Retry Mechanics
Under `mongodb@6.20.0` (as utilized by Mongoose `^8.24.10`), `ClientSession.prototype.withTransaction(fn, options)` implements an outer retry loop for transient transaction errors and an inner retry loop for commit errors:

```text
session.withTransaction(fn)
  ├── Outer Loop: while (!committed)
  │     ├── startTransaction()
  │     ├── fn(session)  <-- RETRIED ON TransientTransactionError
  │     └── Inner Loop: while (!committed)
  │           ├── commitTransaction()
  │           └── catch (commitError)
  │                 ├── if (commitError has UnknownTransactionCommitResult) -> retry commitTransaction()
  │                 ├── if (commitError has TransientTransactionError) -> break to outer loop (retries fn!)
  │                 └── else -> throw commitError (re-thrown out of withTransaction!)
```

### 2.2 Trace of Flaw 1: Dynamic Response ID Generation
In `server/src/controllers/responseController.js:742-753`:
```javascript
response = await withRequiredTransaction(async (session) => {
  const txNow = new Date();
  ...
  const docData = {
    formId: req.params.formId,
    answers: validAnswersToSave,
    submittedBy,
    payloadHash,
    reservationLeaseId: leaseId,
    commitStatus: 'committed',
    ...(idempotencyKey ? { idempotencyKey } : {})
  };

  // Step 3: Insert Response document atomically inside same transaction
  const [created] = await Response.create([docData], { session });
  ...
  // Step 5: StorageJournal transition
  await StorageJournal.updateMany(
    { destinationKey: { $in: promotedFinalKeys }, ... },
    { $set: { status: STORAGE_JOURNAL_STATUS.COMMITTED, responseId: created._id } },
    { session }
  );
  return created;
}, { partitionKey: String(req.params.formId) });
```

**Empirical Verification:**
Evaluating Mongoose model instantiation across retries demonstrates:
```javascript
const docData = { name: 'test' };
const inst1 = new Model(docData); // inst1._id = ObjectId('6b05c55221844b6019017769')
const inst2 = new Model(docData); // inst2._id = ObjectId('6b05c55221844b601901776a')
// inst1._id.equals(inst2._id) === false
```
Because `docData` lacks `_id`, each transaction execution generates a unique `ObjectId`. When a write collision occurs on the designated 16-slot lease barrier or on `Form.lifecycleVersion`, attempt 1 generates $ID_1$, aborts, and attempt 2 generates $ID_2$.
- Pre-transaction S3 copy entries logged to `StorageJournal` before the transaction cannot reference the final Response ID.
- Application logs emitted during attempt 1 log $ID_1$, while the committed entity has $ID_2$.

### 2.3 Trace of Flaw 2: The Ambiguous Commit Destructive Cascade
In `server/src/controllers/responseController.js:812-831`:
```javascript
} catch (uploadOrDbError) {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  // Rollback S3 uploads & reservation ONLY if persistence did not commit
  if (!persistenceCommitted && hasSubmissionReservation) {
    hasSubmissionReservation = false;
    await trackMutationOperation(
      () =>
        SubmissionReservationManager.release(
          leaseId,
          fenceToken,
          uploadedKeys,
          targetFormId
        ),
      { req }
    ).catch(() => {});
  }
  ...
  throw uploadOrDbError;
}
```

Now trace what occurs when `session.commitTransaction()` times out after sending the commit oplog write to the replica-set primary:
1. Driver retries `commitTransaction()` until `maxTimeMS` (10s) or socket timeout occurs.
2. Driver throws `MongoError` with `errorLabels: ['UnknownTransactionCommitResult']` or `name: 'MongoNetworkTimeoutError'`.
3. Execution jumps to `catch (uploadOrDbError)`. At this point, `persistenceCommitted` is still `false`!
4. The controller executes `SubmissionReservationManager.release(...)`.
5. Inside `release()`:
   - For reservations without files (or if staging keys are present): `release()` deletes staging files from S3 and marks the reservation `status: 'abandoned'`, `counterReleased: true`.
   - If no promoted keys were recorded (text-only form), `release()` permanently deletes the reservation record via `SubmissionReservation.deleteOne({ leaseId, fenceToken })`.
6. Meanwhile, on the MongoDB primary, the transaction **successfully committed**!
   - `Response` document was written to disk with `reservationLeaseId: leaseId`.
   - `Form.activeSubmissions` was decremented.
7. The HTTP client receives `500 Internal Server Error`.
8. The HTTP client retries with the exact same `Idempotency-Key`:
   - `Response.findOne({ formId, idempotencyKey })` finds the committed response.
   - It invokes `verifyCommittedIdempotentResponse(existingResponse)`:
     ```javascript
     const linkedReservation = await SubmissionReservation.findOne({
       leaseId: existingResponse.reservationLeaseId
     }).select('status').lean();
     if (linkedReservation && linkedReservation.status !== 'finalized') {
       return false; // linkedReservation is 'abandoned' or null!
     }
     ```
   - Controller returns:
     `409 Conflict: Previous submission with this idempotency key is incomplete or no longer active`!
   - The user is permanently locked out of their submission.

---

## 3. Architecture Specification: Stable Publication & Idempotency Identities

### 3.1 Pre-Generation of Stable Publication Triplet
Before initiating `withRequiredTransaction`, the publication pipeline must pre-generate and bind the stable identity triplet:
$$\text{PublicationIdentity} = \langle \text{formId}, \text{idempotencyKey}, \text{responseId} \rangle$$

1. **Pre-Generate Response ID:**
   ```javascript
   const responseId = new mongoose.Types.ObjectId();
   const publicationAttemptId = crypto.randomUUID();
   ```
2. **Propagate into Pre-Transaction Staging & S3 Promotion:**
   When copying files from staging to canonical (`forms/${formId}/responses/${fileId}.${safeExt}`):
   ```javascript
   await storageService.copyFile(staged.stagingKey, staged.finalKey, {
     formId: form._id,
     reservationLeaseId: leaseId,
     responseId: responseId, // STABLE PRE-RECORDED IDENTITY
     contentType: staged.item.canonicalMime,
     abortSignal: uploadAbortController.signal
   });
   ```
   This ensures `StorageJournal`'s `CopyObject` record is created with `responseId` bound before the transaction starts.

3. **Deterministic Transaction Execution:**
   Inside `withRequiredTransaction(async (session) => { ... })`:
   ```javascript
   const docData = {
     _id: responseId, // EXPLICIT STABLE IDENTITY
     formId: req.params.formId,
     answers: validAnswersToSave,
     submittedBy,
     payloadHash,
     reservationLeaseId: leaseId,
     publicationAttemptId,
     commitStatus: 'committed',
     ...(idempotencyKey ? { idempotencyKey } : {})
   };

   const [created] = await Response.create([docData], { session });
   ```
   **Invariance Property:** Every execution and re-execution of the transaction callback uses the identical `_id: responseId`. WiredTiger write-conflict aborts discard the uncommitted write; the subsequent retry re-inserts the identical `_id`.

### 3.2 Enforcement of Compound Unique Index
The `Response` schema must enforce absolute uniqueness on `{ formId: 1, idempotencyKey: 1 }` with partial filtering:
```javascript
responseSchema.index(
  { formId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
```

#### Index Semantics & Guarantees:
- **Null / Omitted Idempotency Keys:** Excluded from the index by `partialFilterExpression`. Multiple anonymous submissions without keys are permitted without key collision.
- **Concurrent Submissions with Identical Keys ($Req_A$ and $Req_B$):**
  - Both pass the fast-path check.
  - Both acquire reservations ($Lease_A$ and $Lease_B$).
  - Both serialize at the `Form` OCC version lock or designated `InstanceLeaseSlot`.
  - The first transaction commits successfully.
  - The second transaction attempts `Response.create([docData], { session })`. MongoDB raises `MongoServerError: E11000 duplicate key error`.
  - Transaction $B$ aborts. In the catch block, $Req_B$ detects `code: 11000`, cleanly releases $Lease_B$ (cleaning its redundant staging files), looks up the committed response from $Req_A$, verifies it is finalized, and returns `HTTP 200 OK` with $Req_A$'s `_id`.

---

## 4. Architecture Specification: Transaction Outcome Classification & Non-Destructive Quarantine

### 4.1 Strict Error Classification Taxonomy

```text
                         Transaction Error Ingestion
                                      │
           ┌──────────────────────────┴──────────────────────────┐
           ▼                                                     ▼
   Ambiguous Commit?                                      Confirmed Abort?
 (isUnknownCommitError)                                  (Pre-commit / OCC / 409)
           │                                                     │
           ├─► Retain durable reservation                        ├─► Release reservation
           ├─► Preserve all S3 objects                           ├─► Delete staging S3 files
           ├─► Arm non-destructive quarantine                    ├─► Decrement activeSubmissions
           └─► Return HTTP 503 (Retry-After: 2)                  └─► Return 409 / error
```

#### Classification Rules:

1. **`CONFIRMED_ABORT`:**
   - Error occurred prior to `commitTransaction()` (e.g. `Form` deleted, validation failed, OCC mismatch, `InstanceFencedError`, or transaction callback abort).
   - Driver explicitly executed `abortTransaction()` without commit attempt.
   - **Action:** Execute compensation: `SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, targetFormId)`. Purge S3 staging objects. Decrement `Form.activeSubmissions`.

2. **`CONFIRMED_COMMIT`:**
   - `withRequiredTransaction` completed without exception, or error occurred post-commit (e.g. notification email dispatch).
   - **Action:** Disarm compensation (`persistenceCommitted = true`). Proceed to post-commit staging cleanup. Return `HTTP 201 Created`.

3. **`UNKNOWN_COMMIT_OUTCOME`:**
   - Error occurred during `commitTransaction()`, and the outcome cannot be established.
   - Matched by the authoritative predicate `isUnknownTransactionCommitResult(error)`:
     1. `error.hasErrorLabel('UnknownTransactionCommitResult') === true` (or in `error.cause`)
     2. `error.name === 'MongoNetworkTimeoutError'` or `error.cause?.name === 'MongoNetworkTimeoutError'`
     3. `error.name === 'MongoWriteConcernError'` or `error.code === 64` (`WriteConcernFailed` / `wtimeout`)
     4. Network socket errors during commit: `['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ESOCKETTIMEDOUT'].includes(error.code || error.cause?.code)`
     5. Error message contains regex: `/UnknownTransactionCommitResult/i`, `/timed out waiting for write concern/i`, `/wtimeout/i`, `/connection.*closed/i`, or `/socket hang up/i`.
   - **Action:** **HALT DESTRUCTIVE CLEANUP.**
     - Do **NOT** invoke `SubmissionReservationManager.release()`.
     - Retain all S3 staging and canonical objects.
     - Arm non-destructive quarantine: `SubmissionReservationManager.armAmbiguousCommitQuarantine(leaseId, fenceToken, formId)`.
     - Return **`HTTP 503 Service Unavailable`** with `Retry-After: 2` header.

### 4.2 Non-Destructive Quarantine Mechanics
When an ambiguous commit error is intercepted:

```javascript
export class SubmissionReservationManager {
  /**
   * Arms a non-destructive quarantine on a reservation following an ambiguous commit outcome.
   * Preserves all S3 keys, extends reservation TTL, leaves vacuumAt null, and protects against sweepers.
   */
  static async armAmbiguousCommitQuarantine(leaseId, fenceToken, formId, options = {}) {
    const now = new Date();
    const quarantineMs = options.quarantineMs || PROMOTION_QUARANTINE_MS; // 40,000ms
    const quarantinedUntil = new Date(now.getTime() + quarantineMs);
    const extendedExpiry = new Date(now.getTime() + quarantineMs + 10000);

    const updated = await SubmissionReservation.findOneAndUpdate(
      {
        leaseId,
        fenceToken,
        status: { $in: ['active', 'committing'] }
      },
      {
        $set: {
          status: 'committing',
          quarantinedUntil,
          expiresAt: extendedExpiry,
          ambiguousCommitAt: now,
          stagingCleanupStatus: 'pending',
          vacuumAt: null,
          updatedAt: now
        }
      },
      { new: true }
    );

    return updated;
  }
}
```

### 4.3 Client Replay Convergence (HTTP 503 Protocol Contract)
The HTTP response contract for ambiguous outcomes:
- **HTTP Status:** `503 Service Unavailable`
- **Response Headers:** `Retry-After: 2`
- **JSON Body:**
  ```json
  {
    "success": false,
    "code": "TRANSACTION_COMMIT_AMBIGUOUS",
    "message": "Submission processing timed out with an unconfirmed transaction outcome. Please retry with the same idempotency key.",
    "retryable": true
  }
  ```

---

## 5. Concrete Implementation Recommendations

1. **Add `isUnknownTransactionCommitResult` to `server/src/utils/dbTransaction.js`**:
   Comprehensive classification of Mongo error labels, network timeout names, and socket error codes.
2. **Pre-generate `responseId` in `server/src/controllers/responseController.js`**:
   `const responseId = new mongoose.Types.ObjectId();` before entering `withRequiredTransaction`. Pass `_id: responseId` in `docData`.
3. **Intercept ambiguous commits in catch block of `responseController.js`**:
   Check `isUnknownTransactionCommitResult(uploadOrDbError)`. If true, arm quarantine via `SubmissionReservationManager.armAmbiguousCommitQuarantine`, disarm `hasSubmissionReservation`, and return HTTP 503 with `Retry-After: 2`.
4. **Add `publicationAttemptId` to `Response` model schema in `server/src/models/response.js`**.
5. **Implement `armAmbiguousCommitQuarantine` in `server/src/utils/submissionReservationManager.js`**.

---

*Agent C Deliverable Complete.*
