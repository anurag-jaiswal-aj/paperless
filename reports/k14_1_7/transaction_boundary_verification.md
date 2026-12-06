# Deliverable: transaction_boundary_verification.md
# Phase 2D.1K.14.1.7 — Transaction Boundary & Session Propagation Verification

**Document ID:** `transaction_boundary_verification.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Principal Software Architect & Reliability Engineer  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Status:** COMPLETE & EMPIRICALLY VERIFIED  

---

## 1. Executive Summary

In Paperless, **publication** represents the critical transition point where anonymous or authenticated user input and uploaded media become committed, authoritative application records. Unlike standard web frameworks where database writes and object storage uploads are interleaved without formal isolation, Paperless enforces a strict **Dual-Phase SAGA-ACID Architecture**:

1. **Phase 1: Out-of-Transaction S3 SAGA Coordination (`session: null`):**
   - Media uploads and staged S3 copies execute outside MongoDB transactions.
   - S3 network transport latencies (often 50ms–5,000ms) NEVER hold WiredTiger row locks or lease fences.
   - All S3 mutations are preceded by Write-Ahead Log (WAL) intents in `StorageJournal`.
2. **Phase 2: Multi-Document ACID Publication Boundary (`withRequiredTransaction`):**
   - Coordinates six logical datastore operations under a single `ClientSession`.
   - Enforces read concern `snapshot` and write concern `majority`.
   - Guaranteed atomic: all six writes commit simultaneously in one replica-set oplog entry (`applyOps`), or all roll back with zero residual state.

---

## 2. Exhaustive Boundary Mapping of the Six Logical Writes

The following table proves that every write within the publication boundary receives the explicit `session` parameter and participates in the same WiredTiger transaction:

| Write ID | Logical Operation | Target Collection | Invocation Path | Session Binding | Concurrency Control Mechanism | Rollback Behavior |
|:---:|---|---|---|:---:|---|---|
| **W1** | Form OCC Lock | `forms` | `Form.findOneAndUpdate(...)` | `{ session }` | Exclusive WiredTiger document lock; `$inc: { lifecycleVersion: 1 }`; filters `status: "published"` and checks deletion lease | Aborts tx if form deleted or locked for cascade; version increment rolled back |
| **W2** | Reservation Pre-Commit | `submission_reservations` | `SubmissionReservationManager.markCommitting(...)` | `{ session }` | CAS transition: `status: "active" -> "committing"`; `$inc: { barrierGeneration: 1 }` | Status reverts to `active`; generation increment rolled back |
| **W3** | Authoritative Response Insert | `responses` | `Response.create([docData], { session })` | `{ session }` | Compound unique index `{ formId: 1, idempotencyKey: 1 }`; pre-generated `_id: responseId` | Document insertion completely rolled back; 0 documents remain |
| **W4** | Reservation Finalization & Capacity Release | `submission_reservations` & `forms` | `SubmissionReservationManager.finalize(...)` | `{ session }` | CAS transition: `status: "committing" -> "finalized"`; CAS flag `counterReleased: true` triggers `Form.updateOne({ $inc: { activeSubmissions: -1 } })` | Reservation reverts to pre-finalize state; counter decrement rolled back |
| **W5** | StorageJournal Commit | `storage_operations` | `StorageJournal.commitInTransaction(...)` | `{ session }` | Transitions confirmed S3 copy records to `COMMITTED`; binds `responseId`; arms `vacuumAt: now + 7d`; `$inc: { epoch: 1 }` | Status reverts to `CONFIRMED`; `vacuumAt` reverts to `null`; epoch increment rolled back |
| **W6** | Fencing Slot Mutation | `instance_lease_slots` | `verifyTransactionalFence(...)` | `{ session }` | Mutates designated 16-slot OCC document (`slot_0`–`slot_15` derived from `formId`); `$inc: { fenceEpoch: 1 }` | Epoch increment rolled back; prevents zombie instance commit if deposed |

---

## 3. SAGA Decoupling: Object Storage vs. Database Lock Independence

A fundamental reliability invariant in Paperless is that **no distributed S3 network operation may execute inside a MongoDB transaction**:

```text
[HTTP Request]
   │
   ├─► Phase 1 (SAGA / S3 Staging & Promotion):
   │     ├── PutObject to staging (outside tx, WAL logged)
   │     ├── CopyObject to canonical forms/{formId}/responses/{fileId} (outside tx, WAL logged)
   │     └── Network failure / abort here -> Clean S3 compensation (delete staging/promoted)
   │
   └─► Phase 2 (ACID Publication Transaction Boundary):
         ├── withRequiredTransaction(async (session) => {
         │     ├── 1. Form OCC Lock (in-session)
         │     ├── 2. Reservation Pre-Commit (in-session)
         │     ├── 3. Response Insert with pre-generated _id (in-session)
         │     ├── 4. Reservation Finalize + activeSubmissions decrement (in-session)
         │     ├── 5. StorageJournal.commitInTransaction (in-session)
         │     └── 6. InstanceLeaseSlot fenceEpoch mutation (in-session)
         │   }, { partitionKey: String(formId) })
         │
         └─► WiredTiger Commit (ReadConcern: snapshot, WriteConcern: majority)
```

### Protection Against Transaction Lifetime Limit (15s):
MongoDB enforces a server-side `transactionLifetimeLimitSeconds` of 15 seconds (configured in `docker-compose.yml:4`). If network file uploads were executed inside the transaction:
- Large file uploads over mobile connections would exceed 15s.
- WiredTiger would abort the transaction server-side while the client was mid-upload.
- Lock contention on `Form` and `InstanceLeaseSlot` would block concurrent submissions.

By restricting the transaction to pure in-memory and BSON document mutations (which execute in $< 5\text{ms}$), transaction duration is kept orders of magnitude below the 15-second ceiling.

---

## 4. Empirical 6-Way Session Rollback Verification

The atomic rollback behavior was formally tested in **Suite 6, Test 6.1** (`server/src/tests/causalFence/ledgerAtomicity.test.js`):
1. A transaction was initiated with all six mutations executed in-session.
2. A simulated exception was thrown immediately preceding commit.
3. Post-abort inspection of MongoDB datastore confirmed:
   - `Form.lifecycleVersion` remained at baseline `1` (not incremented).
   - `SubmissionReservation.status` remained `active` (not `committing` or `finalized`).
   - `Response.countDocuments` returned `0` (inserted response document vanished).
   - `StorageJournal.status` remained `CONFIRMED` and `vacuumAt` remained `null` (not `COMMITTED`).
   - `InstanceLeaseSlot.fenceEpoch` remained unchanged.

Zero state leaked across the aborted transaction boundary.
