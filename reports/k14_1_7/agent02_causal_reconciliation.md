# Deliverable: `agent02_causal_reconciliation.md`
**Phase**: 2D.1K.14.1.7 — Causal Reconciliation & Ambiguous Barrier Specification  
**Agent**: Agent B (Causal Reconciliation and Ambiguous Barrier Specialist)  
**Status**: COMPLETE / READY FOR IMPLEMENTATION  
**Target Files**:
- `server/src/services/storageReconciliationService.js`
- `server/src/services/prefixSweepService.js`
- `server/src/services/reconciliationScheduler.js`
- `server/src/models/appWorker.js`
- `server/src/models/storageJournal.js`
- Driver Runtime: `mongodb@6.20.0` (Mongoose 8.24.10)

---

## 1. Executive Summary & Threat Vector Analysis

In a hybrid distributed storage architecture where metadata lives in MongoDB and binary assets reside in an S3-compatible object store (AWS S3 / MinIO), background reconciliation services (`StorageReconciliationService`, `PrefixSweepService`) are tasked with discovering unreferenced zombie blobs, cleaning uncommitted upload fragments, and resolving ambiguous write operations.

### The Catastrophic Threat: Negative Read Deletion
The primary hazard in distributed garbage collection is **asymmetric destruction caused by false negative reads**:
1. When a sweeper evaluates whether an S3 object is an orphan, it queries MongoDB:
   - "Does a committed `Response` reference `answers.value.key == destinationKey`?"
   - "Does an active `SubmissionReservation` hold `stagedKeys == destinationKey`?"
   - "Does a `StorageJournal` entry exist with non-terminal status?"
2. If the query returns **negative** (`exists == false` or `findOne == null`), the sweeper assumes the file is unreferenced and permanently calls `s3Provider.deleteFile(destinationKey)`.
3. If this negative read was executed:
   - Against a lagging secondary replica, OR
   - Against a primary using default `local` read concern during an election or stepdown, OR
   - Within a fresh session that failed to establish causal ordering after a user's write, OR
   - In the absence of an explicit causal barrier establishing that the reader's snapshot postdates the user's upload,
   THEN MongoDB will return `false` for records that were in fact successfully committed!
4. **Result**: Valid user files and submitted attachments in S3 are permanently and irrevocably destroyed.

### The Solution: The Explicit Causal Barrier Protocol
To make negative reads provably safe, Agent B has specified the **Explicit Causal Barrier Protocol**:
1. **Barrier Write (`w: majority`)**: Prior to reading, the worker executes a fenced majority write (`wtimeout: 5000ms`) on its lease/fence slot, forcing the MongoDB oplog to advance and establish total order consensus.
2. **ACK Evidence Capture**: The worker extracts the exact BSON `operationTime` and `$clusterTime` from `mongodb@6.20.0`.
3. **Clock Bridging**: For any subsequent session (including fresh sessions), the worker explicitly bridges the logical clocks using `advanceOperationTime` and `advanceClusterTime`.
4. **Primary Majority Read Routing**: All reference checks are strictly bound to `readPreference: 'primary'` and `readConcern: { level: 'majority' }`, forcing WiredTiger to wait until its read snapshot includes all operations up to `afterClusterTime: barrierOperationTime`.
5. **Fail-Closed on Ambiguity**: If the barrier write times out (`wtimeout`), drops connection, or encounters primary stepdown, the worker IMMEDIATELY HALTS, forbids all negative reads, and places all candidate records in a non-destructive 40,000ms quarantine (`quarantinedUntil = now + 40000ms`).

---

## 2. In-Depth Codebase Inspection of Current Services

### A. Inspection of `server/src/services/storageReconciliationService.js`

Lines 91–436 of `storageReconciliationService.js` handle individual record reconciliation, specifically `reconcileUploadOrCopy` and `reconcileDelete`.

#### Critical Flaws Identified:
1. **Un-fenced Batch Selection (Lines 532–548)**:
   ```javascript
   const records = await StorageJournal.find({
     status: { $in: [...] },
     $or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }],
     ...
   }).limit(limit);
   ```
   *Vulnerability*: No session is passed. No `readConcern: 'majority'` is specified. If read from a secondary or with `local` read concern, records that were already confirmed or locked by another worker may be re-claimed in a stale view.
2. **Un-fenced Claim CAS (Lines 108–117)**:
   `StorageJournal.claimForReconciliation` calls `findOneAndUpdate` without session propagation or majority write concern.
3. **Destructive Negative Reads in Two-Tier Reference Check (Lines 320–350)**:
   ```javascript
   // Tier 1: Check if committed Response exists referencing this key
   const isCommitted = await Response.exists({
     'answers.value.key': destinationKey,
     commitStatus: 'committed'
   });
   ```
   *Vulnerability*: `Response.exists` is invoked with NO session, NO `readConcern`, and default read preference. If a user submitted a form 100ms ago and replication to a secondary is lagging by 200ms (or primary read concern is `local`), `Response.exists` returns `null`!
   ```javascript
   // Tier 2: Check if active user submission reservation exists
   const activeReservation = await SubmissionReservation.findOne({
     $or: [ ... ],
     status: { $in: ['active', 'committing'] },
     expiresAt: { $gt: now }
   });
   ```
   *Vulnerability*: Also executed without session or majority read concern. If both Tier 1 and Tier 2 return falsy, the code falls directly into Tier 3:
   ```javascript
   // Tier 3: Unreferenced orphan blob -> Safely delete from storage
   await this.storageAdapter.deleteFile(destinationKey, options);
   await StorageJournal.markCompensated(op.operationId, op.epoch, ...);
   ```
   *Result*: The valid user upload is permanently destroyed in S3.
4. **ReconcileDelete Negative Read Hazard (Lines 465–500)**:
   `reconcileDelete` checks `Response.exists`. If it returns falsy, it executes `this.storageAdapter.deleteFile(destinationKey, options)`. A false negative causes premature deletion of a file whose response is actually live.

### B. Inspection of `server/src/services/prefixSweepService.js`

Lines 99–173 of `prefixSweepService.js` define the 5-Tier Candidate Classification Ladder:
- **Tier 0**: Age check (`minOrphanAgeMs`, 60s).
- **Tier 1**: `StorageJournal.findOne({ destinationKey: key, status: { $in: [...] } }).lean();`
- **Tier 2**: `Response.exists({ 'answers.value.key': key, commitStatus: 'committed' });`
- **Tier 3**: `SubmissionReservation.exists({ $or: [...], status: { $in: ['active', 'committing'] }, expiresAt: { $gt: now } });`
- **Tier 4**: `cleanupColl.countDocuments({ status: { $in: ['cleaning', 'pending'] } });`
- **Tier 5**: Returns `{ isOrphan: true, reason: 'CONFIRMED_UNREFERENCED_ORPHAN' }` and deletes the S3 object (`this.storageAdapter.deleteFile(key)`).

#### Critical Flaws Identified:
1. **Total Absence of ClientSession**: Not a single database query in `classifyCandidate` or `sweepPrefix` accepts or uses a `ClientSession`.
2. **Default Local / Secondary Reads**: Every existence check executes against default connection settings.
3. **No Causal Clock Alignment**: When scanning S3, S3 object listing timestamps are independent of MongoDB's cluster time. If a user uploaded an object to S3 and their HTTP request to save the `Response` in MongoDB is in flight or has just committed to primary, `PrefixSweepService` can scan S3, query MongoDB before the write propagates to the read snapshot, classify the object as an orphan, and delete it immediately.
4. **Raw Checkpoint Upsert (Lines 76–88)**:
   `coll.updateOne({ _id: prefix }, ..., { upsert: true })` does not enforce majority write concern, risking checkpoint rollback on primary stepdown.

---

## 3. Explicit Causal Barrier Context Architecture

To establish verifiable causal consistency across MongoDB and S3 operations, we design the `CausalBarrierContext`.

### A. Context Schema & Specification
```typescript
interface CausalBarrierContext {
  barrierId: string;
  role: string;
  workerId: string;
  incarnationId: string;
  epoch: number;
  slotId: string;
  barrierGeneration: number;
  executedAt: Date;
  acknowledgedAt: Date;
  ackDurationMs: number;
  operationTime: import('bson').Timestamp;
  clusterTime: {
    clusterTime: import('bson').Timestamp;
    signature: {
      hash: import('bson').Binary;
      keyId: import('bson').Long | number | bigint;
    };
  };
  majorityAcked: boolean;
  session: import('mongodb').ClientSession;
}
```

### B. Barrier Write Mechanics & Atomic CAS Predicate
The barrier write is performed against the worker's role document in `app_workers` (or its assigned slot in `InstanceLeaseSlot`).

The write MUST execute with:
- `writeConcern: { w: 'majority', wtimeout: 5000 }`
- Bound to an active, causal `ClientSession` (`causalConsistency: true`).

```javascript
const barrierFilter = {
  _id: role,
  workerId: workerId,
  incarnationId: incarnationId,
  epoch: currentEpoch,
  status: { $in: [APP_WORKER_STATUS.STARTING, APP_WORKER_STATUS.ACTIVE] },
  heartbeatExpiresAt: { $gt: now }
};

const barrierUpdate = {
  $set: {
    lastHeartbeatAt: now,
    'metadata.lastBarrierId': barrierId,
    'metadata.lastBarrierGeneration': barrierGeneration,
    'metadata.lastBarrierAt': now
  }
};
```

#### Why This Guarantees Causal Ordering (Raft / Oplog Invariant):
1. In MongoDB's consensus protocol (Raft variant), a write executed with `w: 'majority'` is committed only after being written to the on-disk oplog of a quorum of replica set members.
2. The server assigns an `operationTime` (BSON Timestamp) representing the exact logical entry point in the replication log.
3. By total ordering of the oplog, **any prior majority write in the entire cluster (e.g. committed `Response`, updated `SubmissionReservation`, or created `StorageJournal`) has an oplog timestamp strictly $\le$ `barrier.operationTime`**.
4. When subsequent queries use `readConcern: { level: 'majority', afterClusterTime: barrier.operationTime }`, WiredTiger blocks read snapshot evaluation until all transactions up to `barrier.operationTime` are committed and visible.
5. Therefore, a negative read (`Response.exists === false`) is provably causal: the document truly does not exist in any majority-committed transaction prior to the barrier.

---

## 4. `mongodb@6.20.0` Driver Mechanics: OperationTime & Clock Bridging

### A. How `operationTime` is Extracted in `mongodb@6.20.0`

In `mongodb@6.20.0`, when any command executes on a `ClientSession`, the driver runs internal helper `updateSessionFromResponse(session, document)` (located in `node_modules/mongodb/lib/sessions.js:808-817`):
```javascript
function updateSessionFromResponse(session, document) {
    if (document.$clusterTime) {
        (0, common_1._advanceClusterTime)(session, document.$clusterTime);
    }
    if (document.operationTime && session && session.supports.causalConsistency) {
        session.advanceOperationTime(document.operationTime);
    }
    ...
}
```
Thus:
- `session.operationTime` is stored directly on the `ClientSession` instance as an instance of `BSON.Timestamp` (e.g. `{ t: 1732488000, i: 1 }`).
- `session.clusterTime` is stored as `{ clusterTime: Timestamp, signature: { hash, keyId } }`.

### B. The Silent Ordering Loss Trap in Fresh Sessions

When creating a new `ClientSession` in `mongodb@6.20.0`:
```javascript
const freshSession = client.startSession({ causalConsistency: true });
```
Inside `ClientSession` constructor (`sessions.js:63-69`):
```javascript
this.operationTime = undefined; // starts as undefined!
```
When applying `afterClusterTime` to read commands (`sessions.js:777-782`):
```javascript
if (session.supports.causalConsistency &&
    session.operationTime &&
    (0, utils_1.commandSupportsReadConcern)(command)) {
    command.readConcern = command.readConcern || {};
    Object.assign(command.readConcern, { afterClusterTime: session.operationTime });
}
```
**THE HAZARD**:
If a worker spins up a fresh session without bridging, `session.operationTime` is `undefined`.
The driver **SILENTLY OMITS `afterClusterTime`**, completely losing causal ordering with the barrier!

### C. The Fresh-Session Clock Bridging Protocol

```javascript
export function bridgeSessionToBarrier(session, barrierContext) {
  if (!session || typeof session.advanceOperationTime !== 'function') {
    throw new TypeError('bridgeSessionToBarrier: valid ClientSession required');
  }
  if (!barrierContext || !barrierContext.operationTime) {
    throw new TypeError('bridgeSessionToBarrier: barrierContext with operationTime required');
  }

  session.advanceOperationTime(barrierContext.operationTime);
  if (barrierContext.clusterTime) {
    session.advanceClusterTime(barrierContext.clusterTime);
  }
}
```

---

## 5. Fail-Closed Protocol for Ambiguous Barrier Writes

### A. Failure Modes & Ambiguity Classifications
1. **`wtimeout` (Write Concern Timeout)**:
   - Accepted on primary, but majority replication did not confirm within 5000ms.
2. **Network Disconnect / Socket Reset (`MongoNetworkError`, `ECONNRESET`)**:
   - TCP connection severed mid-command.
3. **Primary Stepdown (`NotWritablePrimary`, `InterruptedDueToReplStateChange`)**:
   - Replica set elected a new primary during barrier dispatch.
4. **Lease Predicate Rejection (`matchedCount === 0`)**:
   - Worker was partitioned or deposed.

### B. The Four Fail-Closed Rules
1. **Immediate Batch / Sweep HALT**: Instantly abort the batch/sweep cycle.
2. **Absolute Prohibition of Negative Reads**: Zero candidate records may be classified as orphans. Zero S3 deletions.
3. **Non-Destructive Quarantine**: All in-flight records placed into 40-second cooling-off period (`quarantinedUntil = now + 40000ms`).
4. **Worker Self-Fencing & Demotion**: Halt worker upon lease loss.

---

## 6. Implementation Architecture

1. Create `server/src/services/causalBarrierService.js` exporting `CausalBarrierService`, `bridgeSessionToBarrier`, and typed errors.
2. Refactor `StorageReconciliationService` to accept and require `barrierContext` for `reconcileBatch`, `reconcileUploadOrCopy`, and `reconcileDelete`.
3. Refactor `ReconciliationScheduler` to establish `barrierContext` before running batches and enforce 40s quarantine on ambiguous write.
4. Refactor `PrefixSweepService` to execute candidate queries with `readPreference: 'primary'` and `readConcern: 'majority'`.
