# Deliverable 16: `25_scenario_reassessment.md`
# Phase 2D.1K.14.1.7.1 — Reassessment of K.14.1.7 25-Scenario Adversarial Test Matrix

**Document ID:** `25_scenario_reassessment.md`  
**Status:** `TEST-VERIFIED` / `SOURCE-VERIFIED`  

---

## 1. Summary of Reassessment
All 25 tests in `server/src/tests/causalFence/` pass (`25/25`, exit code `0`) on single-node `MongoMemoryReplSet` (`count: 1`, WiredTiger) with mocked S3. However, **passing unit/primitive tests do not establish production safety** where production code fails to wire the tested primitive or mocks away the real distributed hazard:

| Suite | Tests | Pass? | Independent Audit Assessment |
|---|:---:|:---:|---|
| **Suite 1: `slotCollision.test.js` (T01–T05)** | 5/5 | **PASS** | `SOURCE-VERIFIED` & `TEST-VERIFIED` for `dbTransaction.js` `partitionKey` validation and outer-scope `designatedSlotId` stability. Does not test `verifyTransactionalFence` short-circuit when `activeInstanceId === null` in dev/test. |
| **Suite 2: `fenceConflict.test.js` (T06–T08)** | 3/3 | **PASS** | **TEST-ONLY ILLUSION (`COUNTEREXAMPLE`):** Tests manually pass `expectedGeneration = 0` to `markCommitting`, whereas production `responseController.js:734` **omits `expectedGeneration`**, leaving retry invalidation dead in production. |
| **Suite 3: `causalBarrier.test.js` (T09–T12)** | 4/4 | **PASS** | **TEST-ONLY ILLUSION (`COUNTEREXAMPLE`):** Test 3.2 tests `bridgeSessionToBarrier`, which has **zero production callers**; Test 3.4 mocks `AppWorker.findOneAndUpdate` to inject `MongoWriteConcernError`; does not test `startSession` fail-open (`70-76`) or `PrefixSweepService` missing barrier. |
| **Suite 4: `ambiguousCommit.test.js` (T13–T14)** | 2/2 | **PASS** | **INCOMPLETE:** Test 4.2 mocks `mongoose.startSession` (`withTransaction`) to inject `MongoNetworkTimeoutError` after calling `realSession.abortTransaction()`. Does not test CSOT `MongoOperationTimeoutError` (missed by `isUnknownTransactionCommitResult`) or post-50s `sweepAbandonedReservations` stale secondary read. |
| **Suite 5: `publicationIdentity.test.js` (T15–T18)** | 4/4 | **PASS** | `TEST-VERIFIED` for intra-tx `responseId` stability and `{ formId: 1, idempotencyKey: 1 }` partial unique index. Does not test anonymous HTTP retry after `503 TRANSACTION_COMMIT_AMBIGUOUS` or `CopyObject` ignoring `responseId`. |
| **Suite 6: `ledgerAtomicity.test.js` (T19–T21)** | 3/3 | **PASS** | **UNSAFE TTL VERIFIED AS WORKING (`COUNTEREXAMPLE`):** Tests 6.2 & 6.3 verify that `commitInTransaction` and `performStagingCleanup` arm 7-day `vacuumAt`, which Agent D proved **`Unsafe`** because no permanent recovery ledger exists. Test 6.1 does not test `matchedCount === 0` after swallowed `CONFIRMED` update error. |
| **Suite 7: `workerSafety.test.js` (T22–T25)** | 4/4 | **PASS** | Tests `PrefixSweepService.classifyCandidate` directly, masking that `PrefixSweepService` is **unwired in production** and never calls `establishCausalBarrier`. Single-node `count: 1` cannot test secondary replication lag. |
