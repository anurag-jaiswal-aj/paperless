# Deliverable: implementation_decisions.md
# Phase 2D.1K.14.1.7 — Implementation Decisions & Architecture Rationale

**Document ID:** `implementation_decisions.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Principal Software Architect & Reliability Engineer  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Status:** COMPLETE  

---

## 1. Architectural Context & Motivation

Phase 2D.1K.14.1.7 closes the five critical vulnerabilities identified in the independent K.14.1.6.4.3 audit:
1. Missing `partitionKey` fallback selecting a random UUID, breaking deterministic 16-slot fencing (CE-F01).
2. MongoDB driver callback retries (`withTransaction`) passing fence checks after a barrier race (CE-F03).
3. Background reconciliation reads losing causal history across sessions or replica secondary lags (CE-F04).
4. Ambiguous publication commit timeouts triggering destructive reservation release and staging cleanup (CE-F05).
5. Non-deterministic Mongoose `Response._id` generation across callback retries corrupting WAL and tracing.

The following nine formal Implementation Decisions (ID-01 through ID-09) were designed, implemented, and verified.

---

## 2. Decision Log

### ID-01: Mandatory `partitionKey` and Elimination of Random UUID Fallback
- **Problem:** `withRequiredTransaction` allowed `txOptions.partitionKey` to be omitted, generating a random UUID via `crypto.randomUUID()`. This selected an arbitrary slot ($0..15$) with a $15/16$ probability of missing the fence slot used by reconciliation or failover.
- **Decision:** Throw `PartitionKeyRequiredError` (TypeError) immediately if `partitionKey` is undefined, null, empty string, whitespace, boolean, or not a string/number/ObjectId.
- **Rationale:** Failing closed at the function boundary guarantees that every transaction is mapped deterministically to its assigned 16-slot OCC fence slot.
- **File:** `server/src/utils/dbTransaction.js:14-23, 303-315`

### ID-02: Outer-Scope Derivation of `designatedSlotId`
- **Problem:** If slot mapping were re-evaluated inside `session.withTransaction(async (session) => { ... })`, any dynamic state change could theoretically select a different slot on retry.
- **Decision:** Pre-compute `const designatedSlotId = computeDesignatedSlotId(txOptions.partitionKey);` once in outer scope before creating or entering `session.withTransaction`.
- **Rationale:** Invariant preservation across driver-level transient transaction retries. Every retry callback targets the identical slot.
- **File:** `server/src/utils/dbTransaction.js:315-320`

### ID-03: Pre-Generation of Stable `responseId` and `publicationAttemptId`
- **Problem:** Mongoose schema layer instantiates a new `ObjectId` on each invocation of `Response.create([docData], { session })`. When WiredTiger write conflicts cause transaction callback retries, attempt 1 generates $ID_1$, aborts, and attempt 2 generates $ID_2$. This breaks correlation with pre-transaction S3 copy entries in `StorageJournal` and application tracing.
- **Decision:** Pre-generate `const responseId = new mongoose.Types.ObjectId();` and `const publicationAttemptId = crypto.randomUUID();` prior to `withRequiredTransaction`. Pass `_id: responseId` explicitly in `docData`.
- **Rationale:** Guarantees that all executions and re-executions of the transaction callback use the identical `_id`. The pre-transaction `StorageService.copyFile` call receives the exact `responseId` that will be committed to MongoDB.
- **File:** `server/src/controllers/responseController.js:705-725`

### ID-04: Generation-Based Optimistic Concurrency Fencing on Reservations (`barrierGeneration`)
- **Problem:** If a reconciler or failover supervisor touches an active reservation during a network hiccup or stall, the client's driver retry loop could pass the fence check if the document was still active.
- **Decision:** Add `barrierGeneration: { type: Number, default: 0, required: true }` to `SubmissionReservation`. In `markCommitting`, support `expectedGeneration` matching and atomically increment `barrierGeneration: 1` on every state transition (`markCommitting`, `release`, `armAmbiguousCommitQuarantine`).
- **Rationale:** If a background reconciler touches or modifies the reservation, the generation advances. When the client's retried transaction runs `markCommitting(..., expectedGeneration)`, the CAS filter fails, aborting the retry before writing uncommitted data.
- **File:** `server/src/models/submissionReservation.js:36-40`, `server/src/utils/submissionReservationManager.js:458-470`

### ID-05: Non-Destructive Ambiguous Commit Quarantine & HTTP 503 Protocol
- **Problem:** When `session.commitTransaction()` fails with an unconfirmed outcome (`UnknownTransactionCommitResult`, `MongoNetworkTimeoutError`, `wtimeout`), the controller's catch block observed `!persistenceCommitted` and invoked `SubmissionReservationManager.release()`, deleting staging S3 files and marking the reservation abandoned even though the transaction may have committed on the primary. Subsequent client retries returned a permanent `409 Conflict`.
- **Decision:**
  1. Implement `isUnknownTransactionCommitResult(error)` predicate to accurately detect ambiguous commit errors.
  2. In `responseController.js`, intercept ambiguous commit errors: halt destructive release, retain all S3 files, invoke `SubmissionReservationManager.armAmbiguousCommitQuarantine(leaseId, fenceToken, formId)`.
  3. Set `quarantinedUntil = now + 40000ms`, `expiresAt = now + 50000ms`, `status = 'committing'`, `vacuumAt = null`.
  4. Return `HTTP 503 Service Unavailable` with `Retry-After: 2` and `{ success: false, code: 'TRANSACTION_COMMIT_AMBIGUOUS', retryable: true }`.
- **Rationale:** Halting destruction preserves consistency. On client replay, fast-path idempotency checks verify the committed response and return `HTTP 200 OK`. If the transaction did roll back, the 40s quarantine ensures background workers do not touch candidate files until all potential replica writes have settled.
- **File:** `server/src/utils/dbTransaction.js:32-70`, `server/src/controllers/responseController.js:812-845`, `server/src/utils/submissionReservationManager.js:800-825`

### ID-06: Explicit Causal Barrier Protocol & Session Bridging (`CausalBarrierService`)
- **Problem:** Background sweepers and reconcilers evaluating whether an S3 object is an orphan performed queries without sessions or against lagging secondaries. False negative reads resulted in catastrophic deletion of live user files.
- **Decision:**
  1. Create `CausalBarrierService` executing a fenced majority barrier write (`w: 'majority'`, `wtimeout: 5000ms`) on `app_workers` before batch reads.
  2. Capture BSON `operationTime` and `$clusterTime` from the majority acknowledgment.
  3. Provide `bridgeSessionToBarrier(session, barrierContext)` calling `session.advanceOperationTime` and `session.advanceClusterTime`.
  4. If the barrier write fails or times out, immediately abort the reconciliation pass without reading or deleting.
- **Rationale:** Forces the reader's causal clock to be strictly $\ge$ the barrier write time. By replica-set consensus, all user writes committed prior to the barrier write are visible in the reader's snapshot.
- **File:** `server/src/services/causalBarrierService.js:1-120`

### ID-07: Mandatory Primary Read Routing & Majority Read Concern
- **Problem:** Default Mongoose queries use driver default read preference (`secondaryPreferred` or connection string default) and read concern (`local`).
- **Decision:** Explicitly set `{ readPreference: 'primary', readConcern: { level: 'majority' } }` across all existence checks in `StorageReconciliationService` (`reconcileUploadOrCopy`, `reconcileDelete`, `reconcileBatch`) and `PrefixSweepService` (`classifyCandidate`).
- **Rationale:** Primary routing ensures reads never hit lagging secondaries. Majority read concern ensures reads only observe data committed by a majority of nodes, preventing dirty reads or rolled-back data.
- **File:** `server/src/services/storageReconciliationService.js:320-330`, `server/src/services/prefixSweepService.js:103-112`

### ID-08: StorageJournal `commitInTransaction` Integration
- **Problem:** Inline `StorageJournal.updateMany` in `responseController.js` updated status to `COMMITTED` but omitted setting `vacuumAt` and omitted incrementing `epoch`. Records remained in `storage_operations` permanently with `vacuumAt: null`, causing unbounded ledger growth.
- **Decision:** Replace inline call with `StorageJournal.commitInTransaction(promotedFinalKeys, { responseId: created._id, formId, session })`.
- **Rationale:** Arms `vacuumAt: now + 7 days`, increments `epoch`, scopes the filter by `formId`, and ensures consistent WAL lifecycle.
- **File:** `server/src/controllers/responseController.js:775-783`, `server/src/models/storageJournal.js:316-342`

### ID-09: Staging Cleanup TTL Vacuum Arming
- **Problem:** Pre-commit staging uploads created `StorageJournal` entries with `status: CONFIRMED` and `vacuumAt: null`. When `performStagingCleanup` purged the staging files, it deleted the S3 object and logged a `DELETE_OBJECT` record, but never updated the original `PUT_OBJECT` staging record. The original record remained `CONFIRMED` forever.
- **Decision:** In `SubmissionReservationManager.performStagingCleanup`, after purging staging files, execute an atomic `StorageJournal.updateMany` setting `vacuumAt: now + 7 days` and incrementing `epoch` for all purged staging keys.
- **Rationale:** Completely eliminates orphaned WAL records and ensures automatic TTL cleanup by MongoDB's TTL index.
- **File:** `server/src/utils/submissionReservationManager.js:1362-1378`
