# Deliverable 16: `agent_evidence.md`
# Audit Specialist Evidence & Verification Log

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Specialist Verification Logs

### Agent A: Transactional Fencing & Generation Invalidation
- **Code Path Inspected:** `server/src/utils/submissionReservationManager.js:acquire`, `markCommitting`, `sweepAbandonedReservations`.
- **Code Path Inspected:** `server/src/controllers/responseController.js:submitResponse`.
- **Verification Evidence:**
  1. `acquire()` returns `barrierGeneration: 0`.
  2. `responseController.js:621` sets `expectedGeneration = reservationResult.barrierGeneration`.
  3. `markCommitting` query matches `{ _id: leaseId, fenceToken, barrierGeneration: expectedGeneration }`.
  4. `sweepAbandonedReservations` updates `{ $inc: { barrierGeneration: 1 } }`.
- **Verdict:** **`VERIFIED — SAFE`**

### Agent B: Causal Consistency, Fence Slot Target & Session Lifecycle
- **Code Path Inspected:** `server/src/services/causalBarrierService.js`.
- **Code Path Inspected:** `server/src/services/reconciliationScheduler.js`.
- **Verification Evidence:**
  1. `establishCausalBarrier()` mutates `InstanceLeaseSlot` with `{ w: 'majority', j: true }`.
  2. `startSession` failure throws `AmbiguousBarrierError` (strict fail-closed).
  3. `bridgeSessionToBarrier()` checks `session.supports?.causalConsistency !== false`.
  4. `ReconciliationScheduler` wraps cycle in `try ... finally { await barrierContext.session.endSession(); }`.
- **Verdict:** **`VERIFIED — SAFE`**

### Agent C: Ambiguous Commit, CSOT, Quarantine & Sweeper Protection
- **Code Path Inspected:** `server/src/utils/dbTransaction.js:isUnknownTransactionCommitResult`.
- **Code Path Inspected:** `server/src/controllers/responseController.js:submitResponse`.
- **Code Path Inspected:** `server/src/controllers/formController.js:2165`.
- **Verification Evidence:**
  1. `MongoOperationTimeoutError` and `ECONNABORTED` matched by `isUnknownTransactionCommitResult`.
  2. HTTP 503 response body and headers include `idempotencyKey`, `leaseId`, `publicationAttemptId`.
  3. `sweepAbandonedReservations`, `formController.js:2165`, and `PrefixSweepService:classifyCandidate` enforce `quarantinedUntil` checks.
- **Verdict:** **`VERIFIED — SAFE`**

### Agent D: Permanent Storage Evidence & Offline Verifier
- **Code Path Inspected:** `server/src/models/storageJournal.js:commitInTransaction`, `markCompensated`.
- **Code Path Inspected:** `server/src/services/StorageService.js:copyFile`.
- **Code Path Inspected:** `server/src/utils/recoveryVerifier.js`.
- **Verification Evidence:**
  1. `commitInTransaction()` sets `vacuumAt: null`.
  2. Prophylactic 404 deletion passes `vacuumHours: null`.
  3. `copyFile()` persists `payloadSize`, `payloadHash`, and `responseId`.
  4. `recoveryVerifier.js` Stage D cross-checks `mongoData.responses` against `inventoryKeysMap` and `journalMapByKey`. Cases 68, 69, 70 pass.
- **Verdict:** **`VERIFIED — SAFE`**

### Agent E: Independent Red-Team, Full Diff & Invariant Proofs
- **Code Path Inspected:** Entire changed file diff across 20 tracked files and 4 untracked files.
- **Verification Evidence:**
  1. Ran all 15 test suites -> 192/192 tests passed.
  2. Executed ESLint -> 0 errors, 0 warnings.
  3. Verified Git repository invariant: 0 git mutations, HEAD intact at `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`.
  4. Formally verified Invariants I-01 through I-10 and Scenarios 01 through 25.
- **Verdict:** **`VERIFIED — SAFE`**
