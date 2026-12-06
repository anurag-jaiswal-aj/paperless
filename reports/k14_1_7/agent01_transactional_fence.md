# Deliverable: agent01_transactional_fence.md
**Phase 2D.1K.14.1.7: Transactional Fence and Slot Ownership Specialist Report**
**Agent A Analysis & Remediation Architecture**

---

## 1. Executive Summary

This report delivers the authoritative design, analysis, and implementation specification for **Phase 2D.1K.14.1.7: Transactional Fence and Slot Ownership**. The investigation covers:
1. Complete code inspection of `server/src/utils/dbTransaction.js`, `server/src/services/instanceLeaseService.js`, and `server/src/models/instanceLease.js`.
2. Hashing and distribution mapping of all 16 fence slots (`slot_0` to `slot_15`) in `app_instance_lease_slots`.
3. Comprehensive inventory of every transactional caller of `withRequiredTransaction` and `verifyTransactionalFence` across the Paperless codebase.
4. Mandatory remediation design for `partitionKey` enforcement, including removal of the dangerous `crypto.randomUUID()` fallback, strict validation with typed errors (`PartitionKeyRequiredError`), and guaranteed outer-closure slot stability across driver retries.
5. The retry-safe fence invalidation mechanism strictly separating:
   - **Application Instance Ownership** (`instanceId`)
   - **Transaction Fence Identity** (`slotId`)
   - **Publication Attempt Identity** (`leaseId` / `fenceToken`)
   - **Reconciliation Barrier Generation** (`barrierGeneration`)
6. Formal proof that driver callback retries under `TransientTransactionError` cannot commit after barrier invalidation due to durable predicate mismatch.

---

## 2. Codebase Inspection & Baseline Analysis

### 2.1 Architecture Overview
Paperless enforces a single-instance leader architecture backed by MongoDB multi-document ACID transactions. Transactional integrity relies on three sequential fencing points:
- **Point 1 (Pre-Execution Leadership Check)**: `assertInstanceLeader({ minRemainingMs: 2000 })` validates local monotonic and suspend-aware uptime deadlines before entering the transaction.
- **Point 2 (Pre-Commit Leadership Check)**: `assertInstanceLeader({ minRemainingMs: 0 })` validates that process leadership did not expire during callback execution.
- **Point 3 (Datastore-Enforced Boundary Fence)**: `verifyTransactionalFence(session, { slotId })` performs an atomic conditional update on the designated OCC slot document in `app_instance_lease_slots` inside the transaction session.

### 2.2 Critical Vulnerabilities in Baseline Implementation
Inspection of `server/src/utils/dbTransaction.js` lines 193–198 revealed:
```javascript
// Baseline line 194-196 in server/src/utils/dbTransaction.js
const logicalTxId = String(
  txOptions.partitionKey || txOptions.requestId || crypto.randomUUID()
);
const designatedSlotId = computeDesignatedSlotId(logicalTxId);
```

#### Defect 1: Random UUID Fallback (`crypto.randomUUID()`)
When a caller omits `partitionKey` and `requestId`, a new random UUID is generated for each transaction execution. This introduces three severe failure modes:
1. **Broken Serialization Domain**: Concurrent transactions modifying the exact same entity (e.g. Form $F$) can hash to different slots ($slot_3$ vs. $slot_9$), defeating OCC write conflict detection and slot serialization.
2. **Invisible Fencing Target**: Because the slot was chosen at random, external reconciliation barriers, deletion sagas, or quiescence controllers cannot deterministically identify or invalidate the transaction's fence document.
3. **Silent Masking of Programmer Error**: Missing partition keys are silently tolerated rather than failing closed at development or testing time.

#### Defect 2: Inadequate Separation of Invalidation Scopes
In baseline `instanceLeaseService.js`, the primary mechanism for simulating or executing invalidation was `isFencedExplicitly = true`, `activeInstanceId = null`, or expiring the singleton `InstanceLease`.
- This is a coarse, process-wide hammer.
- If a background reconciliation barrier (e.g. storage sweeper, form deletion saga, or reservation timeout) needs to invalidate a single stalled publication attempt, tearing down `activeInstanceId` aborts **all unrelated transactions across the entire application**.
- Scope separation between instance leadership, slot identity, publication attempt, and reconciliation barrier is mandatory.

---

## 3. 16-Slot Partition Mapping & Partition-Key Selection

### 3.1 The 16-Slot OCC Pool Architecture
The collection `app_instance_lease_slots` holds exactly 16 singleton slot documents (`slot_0` through `slot_15`).

```
+-----------------------------------------------------------------------------------+
|                        app_instance_lease_slots Pool                              |
| +----------+ +----------+ +----------+ +----------+ +----------+   +----------+   |
| |  slot_0  | |  slot_1  | |  slot_2  | |  slot_3  | |  slot_4  |...| slot_15  |   |
| |epoch: 142| |epoch: 98 | |epoch: 310| |epoch: 12 | |epoch: 88 |   |epoch: 201|   |
| +----------+ +----------+ +----------+ +----------+ +----------+   +----------+   |
+-----------------------------------------------------------------------------------+
       ^             ^             ^
       |             |             |
   Hash mod 16   Hash mod 16   Hash mod 16
       |             |             |
   Form F_101    Form F_205    User U_990
```

- **Document Schema (`InstanceLeaseSlot`)**:
  - `_id`: String (`'slot_0'` .. `'slot_15'`)
  - `slotIndex`: Number ($0..15$)
  - `instanceId`: String (ID of current leader process)
  - `version`: Number (monotonically incremented on lease acquisition)
  - `fenceEpoch`: Number (monotonically incremented on every transaction committing through this slot)
  - `status`: String (`'ACTIVE'` | `'RELEASED'`)
  - `expiresAt`: Date (heartbeat expiration deadline)
  - `lastTouchAt`: Date (timestamp of last transactional touch)

### 3.2 Hashing Algorithm (`computeDesignatedSlotId`)
```javascript
export const computeDesignatedSlotId = (key) => {
  const logicalTxId = String(key || '');
  let hash = 0;
  for (let i = 0; i < logicalTxId.length; i++) {
    hash = (hash << 5) - hash + logicalTxId.charCodeAt(i);
    hash |= 0;
  }
  const designatedSlotIndex = Math.abs(hash) % 16;
  return `slot_${designatedSlotIndex}`;
};
```
- **Arithmetic Properties**:
  - `(hash << 5) - hash + charCode` implements standard $31 \times hash + c$ (djb2 / Java String.hashCode style).
  - Bitwise OR `hash |= 0` forces 32-bit signed integer representation $[-2^{31}, 2^{31}-1]$.
  - `Math.abs(hash) % 16` uniformly maps inputs into $\{0, 1, ..., 15\}$. (Note: Even for $-2^{31} = -2147483648$, JS `Math.abs` yields $2147483648$, and $2147483648 \pmod{16} = 0$, guaranteeing in-range results).

### 3.3 Partition-Key Selection Verification
The selection of `partitionKey` determines transaction affinity and write conflict boundaries:

| Partition Key Type | Typical Value | Affinity Scope | Concurrency Behavior |
| :--- | :--- | :--- | :--- |
| **Form ID** | `formId.toString()` | Form lifecycle, Question CRUD, Response submission, Deletion claim | Operations on the same form serialize / OCC conflict on the same slot; operations on different forms distribute across 16 slots with ~93.75% independent concurrency |
| **User ID** | `req.user.id` | Form creation (`createForm`) | Prevents duplicate rapid form creation races by the same user |
| **Email** | `normalizedEmail` | User registration (`register`) | Guarantees registration attempts for the same email address serialize on the same slot, preventing duplicate account creation races |
| **Token / Hash** | `resetPasswordToken` | Password reset (`resetPassword`) | Serializes token consumption attempts to prevent TOCTOU token reuse |
| **Job ID** | `jobId.toString()` | Deletion cleanup job heartbeat | Protects specific background cleanup saga state machine |

---

## 4. Comprehensive Inventory of Transaction Callers

### 4.1 Production Callers of `withRequiredTransaction`
Every transactional path in production business logic invokes `withRequiredTransaction`:

| # | File | Line | Method / Context | `partitionKey` Used | Target Slot Mapping Key |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | `controllers/authController.js` | 318 | `register` | `normalizedEmail` | Email string |
| 2 | `controllers/authController.js` | 968 | `forgotPassword` | `user._id.toString()` | User ID string |
| 3 | `controllers/authController.js` | 1078 | `resetPassword` | `resetPasswordToken` | SHA-256 token hash |
| 4 | `controllers/formController.js` | 241 | `createForm` | `req.user.id` | User ID string |
| 5 | `controllers/formController.js` | 438 | `updateForm` | `req.params.id` | Form ID string |
| 6 | `controllers/formController.js` | 679 | `releaseDeletionClaim` | `formId.toString()` | Form ID string |
| 7 | `controllers/formController.js` | 743 | `executeDeletionSaga` (T_claim) | `formId.toString()` | Form ID string |
| 8 | `controllers/formController.js` | 938 | `executeDeletionSaga` (Heartbeat) | `claimedForm._id.toString()` | Form ID string |
| 9 | `controllers/formController.js` | 1030 | `executeDeletionSaga` (Halt unresolved) | `claimedForm._id.toString()` | Form ID string |
| 10 | `controllers/formController.js` | 1150 | `executeDeletionSaga` (Halt fail) | `claimedForm._id.toString()` | Form ID string |
| 11 | `controllers/formController.js` | 1210 | `executeDeletionSaga` (Advance stage) | `claimedForm._id.toString()` | Form ID string |
| 12 | `controllers/formController.js` | 1246 | `executeDeletionSaga` (T_del cascade) | `claimedForm._id.toString()` | Form ID string |
| 13 | `controllers/formController.js` | 1471 | `DeletionCleanupJobRunner` (Heartbeat) | `this.jobId.toString()` | Job ID string |
| 14 | `controllers/formController.js` | 2426 | `addQuestion` | `req.params.id` | Form ID string |
| 15 | `controllers/formController.js` | 2543 | `updateQuestion` | `req.params.formId` | Form ID string |
| 16 | `controllers/formController.js` | 2686 | `deleteQuestion` | `req.params.formId` | Form ID string |
| 17 | `controllers/formController.js` | 2831 | `reorderQuestions` | `req.params.formId` | Form ID string |
| 18 | `controllers/responseController.js` | 688 | `submitResponse` (Persistence commit) | `String(req.params.formId)` | Form ID string |
| 19 | `controllers/responseController.js` | 1978 | `deleteResponse` | `String(req.params.formId)` | Form ID string |
| 20 | `utils/submissionReservationManager.js` | 76 | `acquire` | `String(formId)` | Form ID string |
| 21 | `utils/submissionReservationManager.js` | 150 | `renew` | `String(formId \|\| leaseId)` | Form ID or Lease ID |

**Critical Observation**: All 21 production callers **already provide an explicit `partitionKey`**! The fallback to `crypto.randomUUID()` was only ever invoked by unit tests or malformed callers.

### 4.2 Test Callers Currently Omitting `partitionKey`
A targeted grep across the test suite identified callers that currently omit `partitionKey`:
- `server/src/controllers/f05F06RemediationVerification.test.js`: line 783
- `server/src/controllers/fencingVerification.test.js`: line 524
- `server/src/controllers/quiescenceDisconnectDrain.test.js`: line 412
- `server/src/controllers/quiescenceRemediation2D1F.test.js`: lines 234, 247
- `server/src/controllers/standaloneFailClosed.test.js`: line 124
- `server/src/utils/dbTransaction.test.js`: lines 233, 248, 279

These test callers must be updated to pass `{ partitionKey: 'test-partition-key' }` once strict enforcement is activated.

### 4.3 Callers of `verifyTransactionalFence`
`verifyTransactionalFence` is invoked strictly by:
1. `server/src/utils/dbTransaction.js` (line 256): Main pre-commit boundary fence.
2. `server/src/controllers/fencingVerification.test.js`: Test spies and failure-injection mocks.

---

## 5. Mandatory Remediation for PartitionKey Enforcement

### 5.1 Typed Error Class: `PartitionKeyRequiredError`
A typed error class must be exported from `dbTransaction.js`:

```javascript
export class PartitionKeyRequiredError extends TypeError {
  constructor(
    message = 'A valid, non-empty partitionKey (string, number, or ObjectId) is required for withRequiredTransaction'
  ) {
    super(message);
    this.name = 'PartitionKeyRequiredError';
    this.code = 'PARTITION_KEY_REQUIRED';
    this.statusCode = 400;
  }
}
```

### 5.2 Strict Validation Before Transaction Initialization
Validation must occur **synchronously before calling `mongoose.startSession()`** to ensure no session, network, or server-side transaction resources are allocated on invalid input:

```javascript
export const withRequiredTransaction = async (operation, txOptions = {}) => {
  assertTransactionsSupported();

  // 1. Strict partitionKey Validation (Pre-Session Allocation)
  const rawKey = txOptions?.partitionKey;
  if (rawKey === undefined || rawKey === null) {
    throw new PartitionKeyRequiredError(
      'partitionKey is required in txOptions for withRequiredTransaction'
    );
  }

  let normalizedKey;
  if (typeof rawKey === 'string') {
    normalizedKey = rawKey.trim();
    if (normalizedKey.length === 0) {
      throw new PartitionKeyRequiredError(
        'partitionKey must be a non-empty string'
      );
    }
  } else if (typeof rawKey === 'number') {
    if (Number.isNaN(rawKey)) {
      throw new PartitionKeyRequiredError('partitionKey cannot be NaN');
    }
    normalizedKey = String(rawKey);
  } else if (typeof rawKey === 'object' && rawKey !== null) {
    if (typeof rawKey.toHexString === 'function') {
      normalizedKey = rawKey.toHexString();
    } else if (typeof rawKey.toString === 'function' && rawKey.toString() !== '[object Object]') {
      normalizedKey = rawKey.toString().trim();
    } else {
      throw new PartitionKeyRequiredError(
        'partitionKey object must have a valid string conversion (e.g. ObjectId)'
      );
    }
    if (!normalizedKey) {
      throw new PartitionKeyRequiredError(
        'partitionKey converted to an empty string'
      );
    }
  } else {
    throw new PartitionKeyRequiredError(
      `Invalid partitionKey type "${typeof rawKey}". Expected string, number, or ObjectId.`
    );
  }

  // 2. Stable Key Derivation (Calculated Once in Outer Scope)
  const designatedSlotId = computeDesignatedSlotId(normalizedKey);

  // 3. Pre-Execution Leadership Check (minRemainingMs >= 2000)
  ...
```

### 5.3 Stable Key Derivation Across Driver Retries
By calculating `designatedSlotId` in the outer lexical scope of `withRequiredTransaction` (outside `session.withTransaction(...)`):
- The derivation is deterministic and idempotent.
- If WiredTiger or the MongoDB driver encounters a transient commit error or write conflict (`TransientTransactionError`), the driver re-invokes the inner callback.
- The retried callback closure accesses the exact same `designatedSlotId`.
- No slot drift or slot hopping can ever occur between retry attempts.

---

## 6. Retry-Safe Fence Invalidation Mechanism

### 6.1 The 4-Way Invalidation Architecture
To prevent destructive side-effects where request invalidation disrupts the entire server, four distinct conceptual domains are enforced:

```
+-----------------------------------------------------------------------------------------+
|                                4 SEPARATED DOMAINS                                      |
+-----------------------------+-----------------------------------------------------------+
| 1. Application Instance ID  | Node process leadership in app_instance_leases            |
|                             | ONLY invalidated on node crash / heartbeat partition.     |
+-----------------------------+-----------------------------------------------------------+
| 2. Transaction Fence Slot   | OCC slot (slot_0..slot_15) in app_instance_lease_slots    |
|                             | WiredTiger write-conflict serialization domain.           |
+-----------------------------+-----------------------------------------------------------+
| 3. Publication Attempt ID   | Unique attempt leaseId & fenceToken in reservation        |
|                             | Scoped exclusively to a single client upload / submit.    |
+-----------------------------+-----------------------------------------------------------+
| 4. Barrier Generation       | Monotonic integer counter on reservation / entity         |
|                             | Advanced by reconciliation barrier; breaks retried txs.  |
+-----------------------------+-----------------------------------------------------------+
```

### 6.2 Publication Transaction Conditional Write
Inside `submitResponse` (or any publishing transaction):
1. The transaction acquires a snapshot read on `SubmissionReservation`.
2. Inside `session.withTransaction(async () => { ... })`:
   - Slot Fence Conditional Update:
     ```javascript
     await verifyTransactionalFence(session, {
       useSlots: true,
       slotId: designatedSlotId
     });
     ```
   - Attempt Conditional Write with Predicate:
     ```javascript
     const commitQuery = {
       leaseId,
       fenceToken,
       status: 'active',
       expiresAt: { $gt: txNow },
       barrierGeneration: expectedGeneration // Read during reservation acquisition
     };
     const commitUpdate = {
       $set: {
         status: 'committing',
         updatedAt: txNow
       },
       $inc: {
         barrierGeneration: 1
       }
     };
     const res = await SubmissionReservation.updateOne(commitQuery, commitUpdate, { session });
     if (res.matchedCount !== 1) {
       const fenceErr = new Error('Publication attempt invalidated by reconciliation barrier');
       fenceErr.name = 'PublicationFencedError';
       fenceErr.code = 'PUBLICATION_FENCED';
       fenceErr.statusCode = 409;
       throw fenceErr;
     }
     ```
   - Inserts the `Response` document and updates `StorageJournal` to `COMMITTED`.
   - Transitions `SubmissionReservation` to `status: 'finalized'`, `counterReleased: true`.

### 6.3 Reconciliation Barrier Invalidation
When an asynchronous cancellation, form deletion saga, or storage reconciliation worker runs:
1. It does **NOT** touch `activeInstanceId` or `InstanceLease`.
2. It executes an atomic CAS update against the target publication attempt or form:
   ```javascript
   const barrierResult = await SubmissionReservation.findOneAndUpdate(
     {
       leaseId,
       status: { $in: ['active', 'committing'] }
     },
     {
       $set: {
         status: 'abandoned',
         updatedAt: new Date()
       },
       $inc: {
         barrierGeneration: 1 // Monotonically advance generation
       }
     },
     { new: true, writeConcern: { w: 'majority' } }
   );
   ```

---

## 7. Mathematical & Protocol Proof of Retry-Safety

### 7.1 Scenario: Concurrent Execution, Conflict, and Driver Retry

```
Timeline: Publication Attempt Tx1 vs. Reconciliation Barrier TxB

Time   Publication Transaction (Tx1)               Reconciliation Barrier (TxB)
----   ---------------------------------------     -------------------------------------
T0     Acquires leaseId L1, barrierGeneration=0
T1     withRequiredTransaction(..., {formId})
       Derives slot_4 from formId
T2     Inside session.withTransaction:
       Begins callback Attempt 1
T3     Modifies slot_4 & reservation L1 in memory
       (Uncommitted in WiredTiger)
T4                                                 TxB starts (e.g. deletion claim)
T5                                                 TxB executes updateOne on L1:
                                                   status='abandoned', barrierGeneration=1
                                                   w: 'majority'
T6     WiredTiger detects WriteConflict!
       TxB commits successfully.
       Tx1 Attempt 1 fails with WriteConflict
       (Error label: TransientTransactionError)
T7     MongoDB Driver automatically catches error
       and initiates Callback Attempt 2 (Retry)
T8     Attempt 2 uses SAME slot_4 (from closure)
T9     Attempt 2 executes commitQuery on L1:
       Query: {
         leaseId: L1,
         status: 'active',
         barrierGeneration: 0
       }
T10    Observation: In committed datastore,
       status == 'abandoned' AND
       barrierGeneration == 1.
T11    matchedCount === 0 (Predicate Mismatch)!
T12    Attempt 2 throws PublicationFencedError
       (Non-transient error, code PUBLICATION_FENCED)
T13    MongoDB Driver does NOT retry.
       Transaction aborts immediately.
       Zero zombie data committed!
```

### 7.2 Safety Invariant Guarantees
1. **Safety under Write Conflicts**: If $Tx1$ and $TxB$ overlap in WiredTiger, the write-write conflict forces one to abort. If $TxB$ commits first, $Tx1$ must re-read in its retry snapshot.
2. **Durable Predicate Mismatch**: In the retry snapshot, $TxB$'s write is visible. The conditional update in $Tx1$ requires $\{status: 'active', barrierGeneration: 0\}$. Because the barrier set $status = 'abandoned'$ and $barrierGeneration = 1$, the query matches exactly 0 documents.
3. **No Retries on Fatal Fencing**: `PublicationFencedError` is a clean application error with `statusCode: 409` and lacks `TransientTransactionError`. The MongoDB driver exits `withTransaction` immediately without retrying.
4. **Complete Isolation**: Other requests running concurrently under `activeInstanceId` on different slots or different reservations continue unimpeded.

---

## 8. Concrete Implementation Recommendations

### 8.1 Changes to `server/src/utils/dbTransaction.js`
1. Export `PartitionKeyRequiredError`:
   ```javascript
   export class PartitionKeyRequiredError extends TypeError { ... }
   ```
2. Replace lines 193–198 with strict parameter validation and remove `requestId` / `crypto.randomUUID()` fallback.
3. Keep `designatedSlotId` computed in the outer scope.

### 8.2 Changes to `server/src/models/submissionReservation.js`
Add `barrierGeneration` to the schema:
```javascript
barrierGeneration: {
  type: Number,
  default: 0,
  required: true
}
```

### 8.3 Changes to `server/src/utils/submissionReservationManager.js`
Incorporate `barrierGeneration` checks into:
- `markCommitting(leaseId, fenceToken, session, expectedGeneration = 0)`
- `release(leaseId, fenceToken, ...)`: increment `barrierGeneration: 1` on abandonment.

### 8.4 Test Suite Updates
Add dedicated verification suite `server/src/controllers/transactionalFencePartitioning.test.js`:
- Verify `PartitionKeyRequiredError` is thrown when `partitionKey` is missing, empty, or invalid type.
- Verify that a transient write conflict retrying through driver callback fails closed if the barrier increments `barrierGeneration`.
- Update the 6 test files identified in Section 4.2 to supply explicit partition keys.
