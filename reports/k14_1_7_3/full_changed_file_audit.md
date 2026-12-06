# Deliverable 14: `full_changed_file_audit.md`
# Phase 2D.1K.14.1.7.3 — Complete Changed-File Inventory & Baseline Comparison

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Baseline Git Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Working Tree Status:** 20 Tracked Files Modified, 2 Untracked Production Modules, 8 Untracked Test Files  
**Auditor:** Agent E (Independent Full-Diff & Test-Evidence Red Team)  
**Date:** 2026-11-25  

---

## 1. Executive Summary & Diff Statistics

The independent red team performed a full forensic reconciliation of the working tree against baseline commit `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`.

### Git Diff Statistics (`git diff 16a9b91f7e5e99c111a065b58f2d5cdd7b51b870 --stat`):
```text
 server/src/controllers/coldStorageBarrierVerification.test.js |  12 +-
 server/src/controllers/f05F06RemediationVerification.test.js  |   2 +-
 server/src/controllers/fencingVerification.test.js             |   2 +-
 server/src/controllers/formController.js                       |   5 +-
 server/src/controllers/quiescenceDisconnectDrain.test.js      |   2 +-
 server/src/controllers/quiescenceRemediation2D1F.test.js      |   4 +-
 server/src/controllers/responseController.js                   |  79 ++-
 server/src/controllers/standaloneFailClosed.test.js           |   2 +-
 server/src/models/response.js                                  |   4 +
 server/src/models/storageJournal.js                            |  60 +-
 server/src/models/submissionReservation.js                     |  17 +
 server/src/services/StorageService.js                          | 716 ++++++++++++---------
 server/src/services/instanceLeaseService.js                    | 253 ++++++--
 server/src/services/prefixSweepService.js                      | 106 ++-
 server/src/services/quiescenceService.js                       | 209 ++++--
 server/src/services/reconciliationScheduler.js                 |  54 +-
 server/src/services/storageReconciliationService.js               | 130 +++-
 server/src/utils/dbTransaction.js                              | 123 +++-
 server/src/utils/dbTransaction.test.js                         |  51 +-
 server/src/utils/submissionReservationManager.js               |  99 ++-
 20 files changed, 1365 insertions(+), 565 deletions(-)
```

---

## 2. Reconciled Production vs Test File Classification

In Phase K.14.1.7.2, Deliverable 14 (`reports/k14_1_7_2/full_changed_file_audit.md`) misclassified two core production services (`instanceLeaseService.js` and `quiescenceService.js`) under the test section. The independent red team reconstructs the true, authoritative breakdown below:

### Authoritative Category Breakdown:
- **Tracked Production Files:** 13 files
- **Tracked Test Files:** 7 files
- **Untracked Production Files:** 2 files (`causalBarrierService.js`, `recoveryVerifier.js`)
- **Untracked Test Files:** 8 files (7 causal fence suites + 1 recovery verifier suite)
- **Total Code Artifacts Audited:** 30 files

---

## 3. Comprehensive Inventory of Tracked Production Files (13 Files)

| File Path | Functional Role | Detailed Modifications & Invariants |
|---|---|---|
| `server/src/controllers/responseController.js` | Public submission lifecycle controller | 1. Captures `expectedGeneration = reservationResult.barrierGeneration` and passes it to `markCommitting(..., expectedGeneration)`.<br>2. Hoists `publicationAttemptId` and pre-allocates `responseId` across retries.<br>3. Enforces strict `commitRes.matchedCount === promotedFinalKeys.length` asserting that all staged attachments transition to `COMMITTED`.<br>4. Intercepts CSOT and network errors with `isUnknownTransactionCommitResult`, triggers non-destructive 40s quarantine via `armAmbiguousCommitQuarantine`, and responds with HTTP 503 (`Retry-After: 2`). |
| `server/src/controllers/formController.js` | Form management and deletion cascade | 1. Line 2165: added `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` preventing deletion cascade from destroying files belonging to in-flight ambiguous reservations. |
| `server/src/models/response.js` | Form submission document model | 1. Added schema definition and indexing for `publicationAttemptId`.<br>2. Compound unique index `{ formId: 1, idempotencyKey: 1 }` with partial filter on string keys ensures single submission arbitration. |
| `server/src/models/storageJournal.js` | Storage write-ahead log & tombstone ledger | 1. `commitInTransaction()` sets `vacuumAt: null` permanently (TTL-immune).<br>2. `markCompensated()` supports `vacuumHours: null` for permanent tombstone retention.<br>3. CAS claim queries enforce `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]`. |
| `server/src/models/submissionReservation.js` | Reservation lease document model | 1. Added fields: `barrierGeneration` (Number, default 0), `quarantinedUntil` (Date), `ambiguousCommitAt` (Date), `fencedBy` (String), `fencedAt` (Date).<br>2. Index declarations verified. |
| `server/src/services/StorageService.js` | Primary storage façade | 1. Wraps all remote mutations (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) with `assertStorageMutationAllowed()` and `trackStorageOperation()`.<br>2. Synchronously records `payloadSize`, `payloadHash`, and `responseId` in write-ahead log before copy execution.<br>3. Validates `confRes.matchedCount > 0` on confirmation. |
| `server/src/services/instanceLeaseService.js` | Multi-instance leader leasing & OCC slot fencing | 1. Enforces 16 OCC slots (`slot_0`..`slot_15`).<br>2. Heartbeat verifies all 16 slots are matched.<br>3. `verifyTransactionalFence` mutates designated slot document inside transaction session. |
| `server/src/services/prefixSweepService.js` | Background S3 orphan garbage collector | 1. `getCheckpoint()` enforces `{ readPreference: 'primary' }`.<br>2. `saveCheckpoint()` enforces `{ writeConcern: { w: 'majority' } }`.<br>3. `classifyCandidate()` enforces primary majority read concern across all 5 tiers.<br>4. Tier 3 protects active and quarantined reservations via `$and`/`$or`.<br>5. Cycle wraps with causal write barrier and terminates session in `finally`. |
| `server/src/services/quiescenceService.js` | Quiescence state machine & drain coordinator | 1. Disconnect drain tracking.<br>2. Suppression of TTLMonitor and storage freeze barrier. |
| `server/src/services/reconciliationScheduler.js` | Storage reconciliation periodic scheduler | 1. `runReconciliationCycle()` establishes causal barrier before batch processing.<br>2. Cleans up session deterministically in `finally` block to prevent driver session leakage. |
| `server/src/services/storageReconciliationService.js` | Zombie blob reconciler & compensation engine | 1. Prophylactic 404 deletion passes `vacuumHours: null` for permanent tombstone retention.<br>2. Enforces `primary`/`majority` read query options across existence checks (`Response.exists`, `StorageJournal.exists`).<br>3. Re-quarantines records if remote deletion fails. |
| `server/src/utils/dbTransaction.js` | Transaction wrapper & error classification | 1. `isUnknownTransactionCommitResult()` detects `MongoOperationTimeoutError` (CSOT), `ECONNABORTED`, `MongoNetworkTimeoutError`, `MongoWriteConcernError`, error code 64, and commit timeout error labels.<br>2. Strict `partitionKey` validation rejecting null/undefined/empty string before session creation.<br>3. Derives deterministic slot ID (`computeDesignatedSlotId`). |
| `server/src/utils/submissionReservationManager.js` | Reservation concurrency & sweep lifecycle manager | 1. `acquire()` returns `barrierGeneration: 0`.<br>2. `markCommitting()` verifies `expectedGeneration`.<br>3. `armAmbiguousCommitQuarantine()` sets `quarantinedUntil` (40s), `vacuumAt: null`, and increments `barrierGeneration`.<br>4. `sweepAbandonedReservations` enforces quarantine buffer and increments `barrierGeneration`.<br>5. `performStagingCleanup()` arms 7-day TTL on original staging journal records. |

---

## 4. Comprehensive Inventory of Tracked Test Files (7 Files)

| File Path | Tests | Coverage Scope & Assertions |
|---|---|---|
| `server/src/controllers/coldStorageBarrierVerification.test.js` | 19 | Prophylactic 404 deletion, primary/majority read options, TTL suppression handling. |
| `server/src/controllers/f05F06RemediationVerification.test.js` | 21 | F05/F06 transactional fence validation and quiescence state transitions. |
| `server/src/controllers/fencingVerification.test.js` | 13 | 16-slot OCC fencing, token validation, matchedCount assertions. |
| `server/src/controllers/quiescenceDisconnectDrain.test.js` | 11 | Client disconnect drain, mutation tracking during drain. |
| `server/src/controllers/quiescenceRemediation2D1F.test.js` | 12 | State machine transitions, conservative failover option B. |
| `server/src/controllers/standaloneFailClosed.test.js` | 4 | Standalone node detection, fail-closed startup behavior. |
| `server/src/utils/dbTransaction.test.js` | 17 | CSOT timeoutMS detection, unknown commit results, partitionKey validation. |

---

## 5. Untracked Production & Test Modules (10 Files)

### Production Modules (2 Files):
1. `server/src/services/causalBarrierService.js`:
   - Mutates designated `InstanceLeaseSlot` (`app_instance_lease_slots`, `slot_0`..`slot_15`) with `{ writeConcern: { w: 'majority', j: true } }`.
   - Fails closed with `AmbiguousBarrierError` if `startSession` fails or write concern times out.
   - Bridges logical clocks via `bridgeSessionToBarrier(session, barrierContext)`.
2. `server/src/utils/recoveryVerifier.js`:
   - Offline, read-only recovery set verifier.
   - Stage D Response Attachment Cross-Verification: inspects `mongoData.responses`, validates every file key against `inventoryKeysMap` and `journalMapByKey`.

### Test Modules (8 Files):
1. `server/src/utils/recoveryVerifier.test.js`: 72 tests (Cases 1-70, including Cases 68, 69, 70 verifying Stage D response attachment cross-check).
2. `server/src/tests/causalFence/ambiguousCommit.test.js`: 2 tests (CSOT/network error detection, non-destructive quarantine arming).
3. `server/src/tests/causalFence/causalBarrier.test.js`: 4 tests (majority write ACK, clock bridging, deposed worker handling, timeout).
4. `server/src/tests/causalFence/fenceConflict.test.js`: 3 tests (barrierGeneration matching, race invalidation, callback retry abort).
5. `server/src/tests/causalFence/ledgerAtomicity.test.js`: 3 tests (6-way rollback, permanent TTL-immune commit, staging TTL arming).
6. `server/src/tests/causalFence/publicationIdentity.test.js`: 4 tests (stable responseId across retries, 200 idempotent replay, compound index, anonymous submissions).
7. `server/src/tests/causalFence/slotCollision.test.js`: 5 tests (partitionKey requirement, 16-slot mapping, stable slot across retries).
8. `server/src/tests/causalFence/workerSafety.test.js`: 4 tests (worker CAS claim, 40s quarantine shield, 5-tier classification, majority checkpoint).

---

## 6. Verification of Protected Baseline Files

The red team verified that no protected files were mutated or deleted:
1. `PROJECT_CONTEXT_HANDOVER.md`: Untouched, uncommitted, identical to audit baseline.
2. `reports/k14_1/`, `reports/k14_1_2/`, `reports/k14_1_4/`, `reports/k14_1_7/`, `reports/k14_1_7_1/`, `reports/k14_1_7_2/`: All historical audit reports preserved verbatim.
3. Zero Git mutations executed (`git add`, `git commit`, `git checkout`, `git reset`, `git stash`).
