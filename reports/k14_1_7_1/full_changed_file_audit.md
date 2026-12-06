# Deliverable 9: `full_changed_file_audit.md`
# Phase 2D.1K.14.1.7.1 — Full Changed-File Audit

**Document ID:** `full_changed_file_audit.md`  
**Baseline:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870` (`19` modified tracked files, `1239+ / 521-`, plus untracked files)  
**Status:** `SOURCE-VERIFIED`  

---

## 1. Production Source Files Audited

| File | Key Changes Audited | Independent Audit Findings |
|---|---|---|
| `server/src/utils/dbTransaction.js` | `PartitionKeyRequiredError`, `computeDesignatedSlotId` in outer scope (`305`), `isUnknownTransactionCommitResult` (`32-81`), `timeoutMS: 10000` (`327`). | **GAP:** `isUnknownTransactionCommitResult` misses `MongoOperationTimeoutError` (CSOT `timeoutMS: 10000`) and `ECONNABORTED`; `withOptionalTransaction` (`391-414`) remains unfenced. |
| `server/src/services/instanceLeaseService.js` | 16-slot `InstanceLeaseSlot` mutation in `verifyTransactionalFence` (`179-191`) and `acquireInstanceLease` (`476-498`). | **GAP:** Short-circuits if `activeInstanceId === null` in dev/test (`156-163`); heartbeat `slot` update (`691-707`) runs outside tx and swallows errors. |
| `server/src/models/instanceLease.js` | `InstanceLease` & `InstanceLeaseSlot` schemas (`slot_0..slot_15`, `fenceEpoch`). | `SOURCE-VERIFIED` — consistent with 16-slot OCC fencing. |
| `server/src/models/submissionReservation.js` | Added `barrierGeneration`, `ambiguousCommitAt`, `fencedBy`, `fencedAt`. | **GAP:** `barrierGeneration` is never read/checked by `responseController.js` in production. |
| `server/src/utils/submissionReservationManager.js` | `markCommitting(..., expectedGeneration)`, `armAmbiguousCommitQuarantine`, `performStagingCleanup` 7d TTL on `PUT_OBJECT`. | **GAP:** `sweepAbandonedReservations` Part 1 (`850-886`) ignores `quarantinedUntil` and does not bump `barrierGeneration`; Part 2 (`927, 1043`) runs `Response.exists` without `primary`/`majority`/causal session; staging-only reservations deleted at `1207` without tombstone; `performStagingCleanup` (`1376`) arms 7d TTL on original `PUT_OBJECT`. |
| `server/src/controllers/responseController.js` | Pre-generated `responseId` & `publicationAttemptId` (`571-572`), `commitInTransaction` (`777`), `isUnknownTransactionCommitResult` -> `armAmbiguousCommitQuarantine` -> HTTP `503` (`814-844`). | **CRITICAL GAPS:** `markCommitting` (`734`) omits `expectedGeneration`; `commitInTransaction` (`777`) ignores `matchedCount === 0`; `armAmbiguousCommitQuarantine` errors swallowed (`830`); HTTP 503 omits server-assigned retry ID if `Idempotency-Key` absent. |
| `server/src/services/causalBarrierService.js` | **NEW:** `establishCausalBarrier` on `AppWorker`, `bridgeSessionToBarrier`, `AmbiguousBarrierError`, `WorkerDeposedError`. | **CRITICAL GAPS:** Mutates `AppWorker`, not `InstanceLeaseSlot`; `startSession` failure fails open (`70-76`); `j: true` omitted (`104`); `bridgeSessionToBarrier` is dead code in production and lacks `causalConsistency` guard. |
| `server/src/services/reconciliationScheduler.js` | Calls `establishCausalBarrier` (`337`) and passes `barrierContext` to `reconcileBatch` (`359`). | **GAP:** Never calls `barrierContext.session.endSession()`, leaking a `ClientSession` every batch. |
| `server/src/services/storageReconciliationService.js` | Passes `readPreference: 'primary'`, `readConcern: { level: 'majority' }`, `session` on `Response.exists` and `SubmissionReservation.findOne`. | **GAPS:** `StorageJournal.exists` (`194, 395, 509`) omits session/primary/majority; `COMPENSATED_404` (`211`) sets `vacuumHours: 0`; Tier 2 ignores quarantined `abandoned` reservations; TOCTOU before `deleteFile` (`388-445`). |
| `server/src/services/prefixSweepService.js` | Added `primary`/`majority` in `classifyCandidate` (`103-112`) and `w: 'majority'` in `saveCheckpoint` (`87`). | **CRITICAL GAPS:** Never wired into production startup; never calls `establishCausalBarrier`; `getCheckpoint` (`63`) omits primary/majority; Tier 3 ignores quarantined `abandoned` reservations. |
| `server/src/models/storageJournal.js` | `commitInTransaction` (`316-342`) sets `COMMITTED`, `vacuumAt: now + 7d`, `$inc: { epoch: 1 }`. | **CRITICAL GAP (`Unsafe`):** 7-day `vacuumAt` TTL (`195-198, 335`) destroys recovery provenance for live objects; no permanent recovery ledger exists. |
| `server/src/models/response.js` | Added `publicationAttemptId`; compound partial unique index `{ formId: 1, idempotencyKey: 1 }`. | **GAP:** Does not store `payloadHash`, `operationId`, `etag`, or `sourceKey` for S3 attachments (`32`). |
| `server/src/services/StorageService.js` | Pre-existing + K.14.1.x S3 journaling, `deleteFile`/`deleteFiles` 7d `vacuumAt` (`405, 504`). | **GAPS:** `DISPATCHED` created with `quarantinedUntil: null` (`137-154`); `CONFIRMED` update errors swallowed (`231, 330`); `copyFile` ignores `options.responseId`; `assertStorageMutationAllowed` fails open (`96-104`); `MultipartUpload` has no producer. |
| `server/src/services/quiescenceService.js` | Pre-existing quiescence drain & TTL suppression checks. | Confirmed `confirmedUncommittedQuery` (`1261-1264`) counts `CONFIRMED` with `vacuumAt: null`. |
| `server/src/utils/recoveryVerifier.js` | Offline recovery verifier (untracked from prior phase). | **CRITICAL GAP:** Never inspects `Response` or `SubmissionReservation`; passes empty `storageJournals` when `enforceTwoWayReconciliation: false` or when object+journal both expired; fails healthy >7d objects after journal TTL expiry. |

---

## 2. Test Files Audited

- **7 New Suites (`server/src/tests/causalFence/`):** `slotCollision.test.js` (5), `fenceConflict.test.js` (3), `causalBarrier.test.js` (4), `ambiguousCommit.test.js` (2), `publicationIdentity.test.js` (4), `ledgerAtomicity.test.js` (3), `workerSafety.test.js` (4) -> **25/25 PASS**, but run on single-node `MongoMemoryReplSet` with mocked S3, and `fenceConflict.test.js` / `causalBarrier.test.js` test primitives (`expectedGeneration`, `bridgeSessionToBarrier`) that are **unwired** in production.
- **Modified Existing Suites:** `dbTransaction.test.js` (17/17), `standaloneFailClosed.test.js` (4/4), `fencingVerification.test.js` (13/13), `f05F06RemediationVerification.test.js` (21/21), `quiescenceRemediation2D1F.test.js` (12/12), `coldStorageBarrierVerification.test.js` (19/19), `quiescenceDisconnectDrain.test.js` (11/11 solo; 10/11 under parallel CPU load due to `sleep(40)`/`sleep(250)` timing sensitivity).
