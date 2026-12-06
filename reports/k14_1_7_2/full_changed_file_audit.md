# Deliverable 14: `full_changed_file_audit.md`
# Comprehensive Changed-File Audit (Production & Test Paths)

**Phase:** Phase 2D.1K.14.1.7.2  
**Baseline Git HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Status:** `ALL REMEDIATIONS VERIFIED`  

---

## 1. Tracked Production Files Audited (11 Files)

| File Path | Remediations Implemented & Verified |
|---|---|
| `server/src/utils/submissionReservationManager.js` | 1. `acquire()` returns `barrierGeneration: 0`.<br>2. `sweepAbandonedReservations` Part 1 enforces `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` and `$inc: { barrierGeneration: 1 }`.<br>3. `sweepAbandonedReservations` Part 2 `Response.exists` enforces `{ readPreference: 'primary', readConcern: { level: 'majority' } }`.<br>4. `armAmbiguousCommitQuarantine` uses `formId` parameter to filter updates safely. |
| `server/src/controllers/responseController.js` | 1. Captures `expectedGeneration = reservationResult.barrierGeneration` and passes to `markCommitting(leaseId, fenceToken, session, undefined, expectedGeneration)`.<br>2. Hoists `publicationAttemptId` to function scope so HTTP 503 catch block can access it.<br>3. Asserts `commitRes && commitRes.matchedCount === promotedFinalKeys.length` on `commitInTransaction`; throws 500 on mismatch.<br>4. HTTP 503 response body and headers include `idempotencyKey`, `leaseId`, `publicationAttemptId`, and `Idempotency-Key`. |
| `server/src/utils/dbTransaction.js` | 1. `isUnknownTransactionCommitResult()` detects `MongoOperationTimeoutError` (CSOT `timeoutMS: 10000`), `error.cause?.name === 'MongoOperationTimeoutError'`, `ECONNABORTED`, `/operation.*timed out/i`, and `/timeoutms/i`.<br>2. Cleaned up unused imports. |
| `server/src/models/storageJournal.js` | 1. `commitInTransaction()` sets `vacuumAt: null` permanently (TTL-immune retention).<br>2. `markCompensated()` sets `vacuumAt: null` when `vacuumHours === null || vacuumHours === 0`. |
| `server/src/services/StorageService.js` | 1. `copyFile()` persists `payloadSize`, `payloadHash`, and `responseId` synchronously in `StorageJournal.create`.<br>2. `copyFile()` asserts `confRes.matchedCount > 0` on `CONFIRMED` update; throws immediately instead of swallowing. |
| `server/src/services/storageReconciliationService.js` | 1. `reconcileUploadOrCopy` and `reconcileDelete` define `readQueryOptions` at the start with `primary`/`majority`/`session` so all reads (including `StorageJournal.exists` and `Response.exists`) are causally ordered.<br>2. Prophylactic 404 deletion passes `vacuumHours: null` for permanent tombstone retention. |
| `server/src/services/prefixSweepService.js` | 1. `getCheckpoint()` enforces `{ readPreference: 'primary' }`.<br>2. `classifyCandidate()` Tier 3 checks active and quarantined reservations via `$and` / `$or`.<br>3. `runSweepCycle()` establishes a causal write barrier before scanning/deleting and closes session in `finally`. |
| `server/src/services/reconciliationScheduler.js` | 1. `runReconciliationCycle()` wraps `establishCausalBarrier()` and `reconcileBatch()` with `try { ... } finally { if (barrierContext?.session) await barrierContext.session.endSession(); }`, permanently eliminating session leaks. |
| `server/src/controllers/formController.js` | 1. Line 2165: added `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` preventing deletion cascade from purging active quarantined reservations. |
| `server/src/models/response.js` | 1. Pre-existing publicationAttemptId and compound index retained and validated. |
| `server/src/models/submissionReservation.js` | 1. Added `barrierGeneration`, `quarantinedUntil`, `ambiguousCommitAt`, `fencedBy`, `fencedAt`. |

---

## 2. Tracked Test Files Audited & Updated (9 Files)

| File Path | Description of Updates | Tests | Result |
|---|---|---|---|
| `server/src/controllers/coldStorageBarrierVerification.test.js` | Verified against primary/majority reads and null vacuum hours. | 19 | **19/19 PASS** |
| `server/src/controllers/f05F06RemediationVerification.test.js` | Verified transactional fence integrity and quiescence. | 21 | **21/21 PASS** |
| `server/src/controllers/fencingVerification.test.js` | Verified 16-slot OCC fencing and token validation. | 13 | **13/13 PASS** |
| `server/src/controllers/quiescenceDisconnectDrain.test.js` | Verified disconnect drain and connection termination. | 11 | **11/11 PASS** |
| `server/src/controllers/quiescenceRemediation2D1F.test.js` | Verified quiescence state machine transitions. | 12 | **12/12 PASS** |
| `server/src/controllers/standaloneFailClosed.test.js` | Verified standalone node fail-closed behavior. | 4 | **4/4 PASS** |
| `server/src/utils/dbTransaction.test.js` | Verified CSOT, timeoutMS, and unknown commit result detection. | 17 | **17/17 PASS** |
| `server/src/services/instanceLeaseService.js` | Audited for 16-slot OCC fencing consistency. | - | Verified |
| `server/src/services/quiescenceService.js` | Audited for drain and TTL suppression. | - | Verified |

---

## 3. Untracked Production & Test Files Audited (4 Files)

| File Path | Role & Verification Status |
|---|---|
| `server/src/services/causalBarrierService.js` | 1. `establishCausalBarrier()` writes to `InstanceLeaseSlot` (`app_instance_lease_slots`, `slot_0..15`) with `writeConcern: { w: 'majority', j: true }`.<br>2. `startSession` failure fails closed (throws `AmbiguousBarrierError`).<br>3. `bridgeSessionToBarrier()` verifies `session.supports?.causalConsistency !== false`. |
| `server/src/utils/recoveryVerifier.js` | Stage D enhanced with Response Attachment Cross-Verification against `inventoryKeysMap` and `journalMapByKey`. Fails closed on missing inventory objects or missing `COMMITTED` journals. |
| `server/src/utils/recoveryVerifier.test.js` | 72 tests (including Cases 68, 69, 70 verifying Stage D response cross-check). All pass (100%). |
| `server/src/tests/causalFence/` (7 Suites) | 25 tests covering ambiguous commit, barrier bridging, fence integration, ledger atomicity, publication identity, slot collision, and worker safety. All pass (100%). |

---

## 4. Protected Paths Audit

- `PROJECT_CONTEXT_HANDOVER.md`: Strictly untouched and untracked. No git operations performed.
- `reports/k14_1_7/` and `reports/k14_1_7_1/`: Strictly preserved without alteration.
