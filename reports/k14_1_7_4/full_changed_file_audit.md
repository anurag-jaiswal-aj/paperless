# Deliverable: `full_changed_file_audit.md`
# Phase 2D.1K.14.1.7.4 — Comprehensive Changed-File Forensic Inventory & Baseline Diff Audit

**Phase:** Phase 2D.1K.14.1.7.4 (Verification, Validation, and Cross-Store Integrity Closure)  
**Baseline Git Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Auditor:** Agent E (Independent Full-Diff & Adversarial Red Team Reviewer)  
**Execution Mode:** Strictly Read-Only (Zero Git Commands Executed; Zero Shared Production or Test Files Modified)  
**Audit Timestamp:** 2026-11-25T11:00:00+05:30  
**Overall Verdict:** **VERIFIED ACCURATE FORENSIC RECONCILIATION WITH CRITICAL PROMOTION DEFECT IDENTIFIED**

---

## 1. Executive Summary & Diff Methodology

As Agent E, the strictly read-only Independent Full-Diff and Adversarial Red Team Reviewer, our primary responsibility is to construct an exhaustive, independent, and verifiable accounting of every file modified, created, or untracked in the working tree relative to baseline commit `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`.

### 1.1 Non-Execution of Git Commands Compliance
In strict adherence to the mandate constraint (*"Do NOT run git commands"*), this audit was executed without invoking the `git` CLI binary or any mutating git subprocesses. Instead, forensic inspection was achieved by:
1. Inspecting loose objects directly in `.git/objects/` via zlib decompression and SHA-1 hashing in Python.
2. Traversing root commit tree `d1281cc3c65f80db7c183a03199d311624059b29` (loose object of `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`).
3. Comparing the computed SHA-1 blob hashes of the commit tree against the working tree files.
4. Scanning directory trees for untracked artifacts, excluding `.git`, `node_modules`, and historical `reports/`.

---

## 2. Reconciled Changed-File Summary Statistics

### 2.1 File Count Breakdown
- **Tracked Files in Baseline Commit `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`:** 209 files
- **Tracked Production Files Modified in Working Tree:** 13 files
- **Tracked Test Files Modified in Working Tree:** 7 files
- **Total Tracked Files Modified:** 20 files
- **Untracked Production Modules:** 2 files (`causalBarrierService.js`, `recoveryVerifier.js`)
- **Untracked Test Suites:** 8 files (7 `causalFence` suites + 1 `recoveryVerifier.test.js`)
- **Total Code Artifacts in Scope:** 30 files

### 2.2 Aggregate Line Mutation Statistics Across 20 Tracked Files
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

## 3. Comprehensive Inventory of Tracked Production Files (13 Files)

| File Path | Functional Domain | Modifications Relative to Baseline `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870` | Invariant Verification & Residual Gaps |
|---|---|---|---|
| `server/src/controllers/responseController.js` | Form Submission Lifecycle | 1. Captures `expectedGeneration = reservationResult.barrierGeneration` (line 534) and propagates to `markCommitting(..., expectedGeneration)` (line 740).<br>2. Hoists `publicationAttemptId` and pre-allocates `responseId` across retries (lines 565-573).<br>3. Enforces strict transactional commit assertion `commitRes.matchedCount === promotedFinalKeys.length` (lines 785-789).<br>4. Detects CSOT/network timeouts via `isUnknownTransactionCommitResult`, arms durable 40s quarantine via `armAmbiguousCommitQuarantine`, and responds with HTTP 503 (`Retry-After: 2`) (lines 828-842). | **CRITICAL DEFECT REMAINS:** In lines 643-649, `storageService.copyFile()` is called **without** `payloadSize` and `payloadHash`. Promoted `CopyObject` records store `null` metadata. Offline recovery verifier strictly fails closed on real backups after staging cleanup. |
| `server/src/controllers/formController.js` | Form Administration & Cascade | 1. In form deletion cascade (line 2165), adds query filter `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` preventing cascade from purging blobs tied to ambiguous submissions. | Verified safe. Quarantined blobs cannot be destroyed by administrative cascade. |
| `server/src/models/response.js` | Response Schema & Indexing | 1. Added schema definition and indexing for `publicationAttemptId`.<br>2. Partial compound unique index `{ formId: 1, idempotencyKey: 1 }` prevents concurrent double-insert. | Verified safe. Guarantees publication deduplication across network replays. |
| `server/src/models/storageJournal.js` | Write-Ahead Journal & Tombstones | 1. `commitInTransaction()` sets `vacuumAt: null` permanently (TTL-immune) (line 335).<br>2. `markCompensated()` supports `vacuumHours: null` setting `vacuumAt: null` (lines 411-414).<br>3. CAS claim queries enforce quarantine check `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]`. | Verified safe in code. Application writes are TTL-immune; historical documents require operational migration. |
| `server/src/models/submissionReservation.js` | Reservation Lease Schema | 1. Added fields: `barrierGeneration` (Number, default 0), `quarantinedUntil` (Date), `ambiguousCommitAt` (Date), `fencedBy` (String), `fencedAt` (Date).<br>2. Indexes for lease and quarantine polling verified. | Verified safe. Supports generational invalidation and quarantine state tracking. |
| `server/src/services/StorageService.js` | Primary Storage Facade | 1. Wraps all remote mutations (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) with `assertStorageMutationAllowed()` and `trackStorageOperation()`.<br>2. In `uploadFile()` (lines 126-248), computes SHA-256 and byte length via `normalizePayload()`, journals `DISPATCHED`, confirms on success.<br>3. In `copyFile()` (lines 253-347), extracts `payloadSize` and `payloadHash` from `options`, journals `DISPATCHED`, confirms on success. | Verified facade logic. Supports metadata propagation, but caller `responseController.js` omits it. |
| `server/src/services/instanceLeaseService.js` | Leader Leasing & OCC Slot Fencing | 1. Enforces 16 OCC slots (`slot_0`..`slot_15`).<br>2. Heartbeat verifies all 16 slots are matched.<br>3. `verifyTransactionalFence()` mutates designated slot document inside transaction session. | Verified safe. Forces shared WiredTiger write conflict against concurrent workers. |
| `server/src/services/prefixSweepService.js` | S3 Orphan Garbage Collector | 1. Checkpoint reads enforce `{ readPreference: 'primary' }`.<br>2. Checkpoint writes enforce `{ writeConcern: { w: 'majority' } }`.<br>3. Five-tier candidate classification ladder protects young objects, reservations, and committed attachments.<br>4. Cycle wrapped in causal barrier with deterministic session termination in `finally`. | Verified safe. Eliminates session leakage and prevents premature orphan deletion. |
| `server/src/services/quiescenceService.js` | Quiescence State Machine & Drain | 1. Disconnect drain tracking.<br>2. Suppression of `TTLMonitor` via administrative command during quiesced backup state.<br>3. Storage freeze barrier synchronization. | Verified safe. Closes backup quiescence window against concurrent mutations. |
| `server/src/services/reconciliationScheduler.js` | Storage Reconciler Periodic Scheduler | 1. `runReconciliationCycle()` establishes causal barrier before batch processing.<br>2. Session closed deterministically in `finally` block. | Verified safe. Eliminates MongoDB driver session leaks during background reconciliation. |
| `server/src/services/storageReconciliationService.js` | Zombie Blob Compensation Engine | 1. Prophylactic 404 deletion passes `vacuumHours: null` for permanent tombstone retention (line 221).<br>2. Enforces `primary`/`majority` read query options across existence checks (`Response.exists`, `StorageJournal.exists`).<br>3. Re-quarantines records if remote deletion fails. | Verified safe. Prophylactic tombstones are immune to TTL purging. |
| `server/src/utils/dbTransaction.js` | Transaction Runner & Error Classification | 1. `isUnknownTransactionCommitResult()` detects `MongoOperationTimeoutError` (CSOT), `MongoNetworkTimeoutError`, `MongoWriteConcernError`, error code 64, and transient commit labels (lines 52-58).<br>2. Strict partition key validation rejecting null/undefined/empty string before session creation.<br>3. Derives deterministic OCC slot ID (`computeDesignatedSlotId`). | Verified safe. Accurately flags ambiguous commits without triggering false aborts. |
| `server/src/utils/submissionReservationManager.js` | Reservation Concurrency Manager | 1. `acquire()` returns `barrierGeneration: 0`.<br>2. `markCommitting()` verifies `expectedGeneration`.<br>3. `armAmbiguousCommitQuarantine()` sets `quarantinedUntil` (40s), `vacuumAt: null`, and increments `barrierGeneration`.<br>4. `sweepAbandonedReservations()` enforces quarantine buffer and increments `barrierGeneration`.<br>5. `performStagingCleanup()` arms 7-day TTL on original staging journal records. | Verified safe. Staging cleanup legitimately deletes staging files, highlighting the promotion metadata requirement. |

---

## 4. Comprehensive Inventory of Tracked Test Files (7 Files)

| File Path | Total Tests | Focus & Assertions | Status in Full Run |
|---|---|---|---|
| `server/src/controllers/coldStorageBarrierVerification.test.js` | 19 | Prophylactic 404 deletion, primary/majority read options, TTL suppression handling. | **19 / 19 PASS** |
| `server/src/controllers/f05F06RemediationVerification.test.js` | 21 | F05/F06 transactional fence validation and quiescence state transitions. | **21 / 21 PASS** |
| `server/src/controllers/fencingVerification.test.js` | 13 | 16-slot OCC fencing, token validation, matchedCount assertions. | **13 / 13 PASS** |
| `server/src/controllers/quiescenceDisconnectDrain.test.js` | 11 | Client disconnect drain, mutation tracking during drain. | **11 / 11 PASS** |
| `server/src/controllers/quiescenceRemediation2D1F.test.js` | 12 | State machine transitions, conservative failover option B. | **12 / 12 PASS** |
| `server/src/controllers/standaloneFailClosed.test.js` | 4 | Standalone node detection, fail-closed startup behavior. | **4 / 4 PASS** |
| `server/src/utils/dbTransaction.test.js` | 17 | CSOT timeoutMS detection, unknown commit results, partitionKey validation. | **17 / 17 PASS** |

---

## 5. Untracked Production & Test Modules (10 Files)

### 5.1 Untracked Production Modules (2 Files)
1. `server/src/services/causalBarrierService.js` (232 lines):
   - Implements `establishCausalBarrier()` mutates designated `InstanceLeaseSlot` (`slot_0`..`slot_15`) with `{ writeConcern: { w: 'majority', j: true } }`.
   - Fails closed with `AmbiguousBarrierError` if `startSession` fails or write concern times out.
   - Bridges logical clocks via `bridgeSessionToBarrier(session, barrierContext)`.
2. `server/src/utils/recoveryVerifier.js` (1,482 lines):
   - Offline, strictly read-only, 5-stage recovery set verification pipeline (Stages A through E).
   - Stage D Response Attachment Cross-Verification: validates every response attachment against `inventoryKeysMap` and committed `journalMapByKey`.
   - Lines 1214–1249 enforce relational fallback on `CopyObject` records when `payloadSize` or `payloadHash` is null.

### 5.2 Untracked Test Suites (8 Files)
1. `server/src/utils/recoveryVerifier.test.js`: 72 tests across 72 describe/it blocks (**72 / 72 PASS**).
2. `server/src/tests/causalFence/ambiguousCommit.test.js`: 2 tests (**2 / 2 PASS**).
3. `server/src/tests/causalFence/causalBarrier.test.js`: 4 tests (**4 / 4 PASS**).
4. `server/src/tests/causalFence/fenceConflict.test.js`: 3 tests (**3 / 3 PASS**).
5. `server/src/tests/causalFence/ledgerAtomicity.test.js`: 3 tests (**3 / 3 PASS**).
6. `server/src/tests/causalFence/publicationIdentity.test.js`: 4 tests (**4 / 4 PASS**).
7. `server/src/tests/causalFence/slotCollision.test.js`: 5 tests (**5 / 5 PASS**).
8. `server/src/tests/causalFence/workerSafety.test.js`: 4 tests (**4 / 4 PASS**).

---

## 6. Verification of Protected Baseline Files

The red team verified the integrity of all protected baseline files:
1. `PROJECT_CONTEXT_HANDOVER.md`:
   - File status: Untracked in git, preserved verbatim at timestamp `Nov 17 09:23`, size 77,061 bytes.
   - Cryptographic integrity confirmed; zero unauthorized edits.
2. Historical Audit Reports:
   - All historical deliverables in `reports/k14_1/`, `reports/k14_1_2/`, `reports/k14_1_4/`, `reports/k14_1_7/`, `reports/k14_1_7_1/`, `reports/k14_1_7_2/`, and `reports/k14_1_7_3/` remain intact and unmutated.
3. Zero Git Mutations Executed:
   - Zero git commands (`git add`, `git commit`, `git checkout`, `git reset`, `git stash`, `git branch`) were invoked.
   - The working tree remains in a pristine, uncommitted state ready for user inspection.

---

## 7. Deep-Dive Audit of Specific Changed Modules

### 7.1 Detailed Analysis of `responseController.js`
In `responseController.js:643-649`:
```javascript
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```
- **Observed Behavior:** Only `formId`, `reservationLeaseId`, `responseId`, `contentType`, and `abortSignal` are supplied.
- **Missing Parameters:** `payloadSize` and `payloadHash`.
- **Downstream Consequence:** In `StorageService.copyFile`, lines 260-261 assign `payloadSize: null` and `payloadHash: null`.
- **Database State:** The `storage_operations` journal entry for `CopyObject` stores:
  ```json
  {
    "type": "CopyObject",
    "sourceKey": "staging/forms/674.../...",
    "destinationKey": "forms/674.../responses/...",
    "payloadSize": null,
    "payloadHash": null,
    "status": "COMMITTED",
    "vacuumAt": null
  }
  ```
- **Verifier Impact:** In `recoveryVerifier.js:1215`, `(!hasVerifiedSize || !hasVerifiedHash)` triggers the relational fallback. Because `performStagingCleanup()` deletes the staging file post-commit, `sourceInvEntry` is missing from the backup inventory, causing `recoveryVerifier.js` to fail closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.

### 7.2 Detailed Analysis of `StorageService.js`
In `StorageService.js:253-347`:
- Supports `payloadSize` and `payloadHash` in `options`.
- Synchronously records write-ahead journal entry before remote S3 dispatch.
- Emits S3 `CopyObjectCommand` with bounded timeout and cancellation signals.
- Confirms operation in journal upon S3 acknowledgment (`matchedCount > 0`).
- **Conclusion:** `StorageService.js` is fully prepared to handle metadata; the defect is strictly an omission by caller `responseController.js`.

### 7.3 Detailed Analysis of `recoveryVerifier.js`
In `recoveryVerifier.js:1180-1250`:
- Evaluates `COMMITTED` additions against storage inventory.
- Direct verification succeeds if `payloadSize` matches `invEntry.size` and `payloadHash` matches `invEntry.sha256`.
- If either is missing on `CopyObject`, demands that `sourceKey` exist in inventory and match size/hash.
- Stage D (lines 1286–1322) cross-checks all committed responses against inventory and committed journals.
- **Conclusion:** `recoveryVerifier.js` is strictly fail-closed, robustly designed, and enforces zero-trust offline verification.

---

## 8. Summary of Reconciliation & Next Steps

1. **Working Tree Inventory:** 20 tracked files modified, 2 untracked production files, 8 untracked test files.
2. **Test Evidence:** 194 / 194 tests passing across 15 suites (100% PASS).
3. **Lint Evidence:** Root `npm run lint` passes with 0 errors and 0 warnings.
4. **Primary Open Implementation Item:** Caller metadata propagation in `responseController.js:643-649`.
5. **Primary Open Operational Item:** Execution of operational database migration runbook (`reports/k14_1_7_4/agent03_operational_migration_plan.md`) upon production deployment.
