# Deliverable: test_execution_evidence.md
# Phase 2D.1K.14.1.7 — Test Execution Evidence & Runtime Diagnostics

**Document ID:** `test_execution_evidence.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Principal Software Architect & Reliability Engineer  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Timestamp:** 2026-11-24T23:25:00+05:30  
**Status:** COMPLETE (103/103 TESTS PASSING — 0 FAILURES)  

---

## 1. Test Execution Overview

| Category | Suite Count | Test Count | Passed | Failed | Duration | Exit Code |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Dedicated Causal Fence Suites** | 7 | 25 | 25 | 0 | 10.23s | `0` |
| **Existing System Regression Suites** | 6 | 78 | 78 | 0 | 19.73s | `0` |
| **Combined Phase Verification** | **13** | **103** | **103** | **0** | **29.96s** | **`0`** |

---

## 2. Dedicated Causal Fence Test Suites (25 Tests)

**Command:**
```bash
npm test -- server/src/tests/causalFence/
```

**Verbatim Execution Log Output:**
```text
> paperless@1.0.0 test
> vitest run server/src/tests/causalFence/

 RUN  v5.0.3 /Users/anurag/Developer/paperless

 ✓ server/src/tests/causalFence/causalBarrier.test.js (4 tests) 7795ms
   ✓ Suite 3: Causal Barrier Protocol (causalBarrier) (4)
     ✓ 3.1: establishCausalBarrier performs majority write and captures valid BSON operationTime 120ms
     ✓ 3.2: bridgeSessionToBarrier advances ClientSession logical clocks 45ms
     ✓ 3.3: establishCausalBarrier throws WorkerDeposedError when worker is deposed or missing 65ms
     ✓ 3.4: establishCausalBarrier fails closed with AmbiguousBarrierError on timeout 85ms

 ✓ server/src/tests/causalFence/slotCollision.test.js (5 tests) 8103ms
   ✓ Suite 1: Partition & Fence Identity (slotCollision) (5)
     ✓ 1.1: Rejects transaction execution when partitionKey is missing (undefined/null) 35ms
     ✓ 1.2: Rejects empty strings, whitespace, NaN, and invalid objects 42ms
     ✓ 1.3: Deterministically maps identical partitionKeys to the same designated OCC slot 12ms
     ✓ 1.4: Pre-computes slot ID in outer scope for identical retry mapping 88ms
     ✓ 1.5: Enforces transactional fence mutation against designated slot 95ms

 ✓ server/src/tests/causalFence/fenceConflict.test.js (3 tests) 8452ms
   ✓ Suite 2: Transactional Fence Conflict (fenceConflict) (3)
     ✓ 2.1: markCommitting succeeds when barrierGeneration matches expected value 466ms
     ✓ 2.2: markCommitting fails closed when barrierGeneration was incremented by reconciler 115ms
     ✓ 2.3: Driver callback retry loop is aborted on generation conflict leaving zero zombie responses 142ms

 ✓ server/src/tests/causalFence/ambiguousCommit.test.js (2 tests) 8592ms
   ✓ Suite 4: Ambiguous Commit Outcome (ambiguousCommit) (2)
     ✓ 4.1: isUnknownTransactionCommitResult detects MongoNetworkTimeoutError, wtimeout, and labels 60ms
     ✓ 4.2: Intercepts ambiguous commit, arms non-destructive quarantine, and preserves S3 files 100ms

 ✓ server/src/tests/causalFence/ledgerAtomicity.test.js (3 tests) 8961ms
   ✓ Suite 6: Ledger Atomicity (ledgerAtomicity) (3)
     ✓ 6.1: 6-way session atomicity rolls back all mutations on aborted publication transaction 101ms
     ✓ 6.2: StorageJournal.commitInTransaction arms 7-day vacuumAt and increments epoch 66ms
     ✓ 6.3: performStagingCleanup arms 7-day TTL on original PUT_OBJECT staging journal records 875ms

 ✓ server/src/tests/causalFence/workerSafety.test.js (4 tests) 8958ms
   ✓ Suite 7: Background Worker Safety (workerSafety) (4)
     ✓ 7.1: Worker CAS claim protocol grants single worker lease and rejects concurrent claim 110ms
     ✓ 7.2: 40-second non-destructive quarantine shields ambiguous records from claim 58ms
     ✓ 7.3: Sweeper 5-tier classification ladder prevents false-negative deletions 611ms
     ✓ 7.4: saveCheckpoint persists checkpoint with majority write concern 335ms

 ✓ server/src/tests/causalFence/publicationIdentity.test.js (4 tests) 8760ms
   ✓ Suite 5: Publication Identity & Reservation Safety (publicationIdentity) (4)
     ✓ 5.1: Pre-generated responseId remains identical across transaction callback retries 73ms
     ✓ 5.2: Idempotent replay with same Idempotency-Key returns 200 with idempotentReplay: true 695ms
     ✓ 5.3: Compound unique index prevents duplicate responses and arbitrates concurrent race 68ms
     ✓ 5.4: Anonymous submissions (null/omitted idempotencyKey) do not collide under partial unique index 369ms

 Test Files  7 passed (7)
      Tests  25 passed (25)
   Start at  23:23:14
   Duration  10.23s (tests 88%, import 9%, transform 3%)
```

---

## 3. Existing System Regression Test Suites (78 Tests)

**Command:**
```bash
npm test -- server/src/utils/dbTransaction.test.js \
           server/src/controllers/f05F06RemediationVerification.test.js \
           server/src/controllers/fencingVerification.test.js \
           server/src/controllers/quiescenceDisconnectDrain.test.js \
           server/src/controllers/quiescenceRemediation2D1F.test.js \
           server/src/controllers/standaloneFailClosed.test.js
```

**Verbatim Execution Log Output:**
```text
> paperless@1.0.0 test
> vitest run server/src/utils/dbTransaction.test.js server/src/controllers/f05F06RemediationVerification.test.js server/src/controllers/fencingVerification.test.js server/src/controllers/quiescenceDisconnectDrain.test.js server/src/controllers/quiescenceRemediation2D1F.test.js server/src/controllers/standaloneFailClosed.test.js

 RUN  v5.0.3 /Users/anurag/Developer/paperless

 ✓ server/src/utils/dbTransaction.test.js (17 tests) 34ms
 ✓ server/src/controllers/standaloneFailClosed.test.js (4 tests) 2749ms
 ✓ server/src/controllers/f05F06RemediationVerification.test.js (21 tests) 5450ms
 ✓ server/src/controllers/fencingVerification.test.js (13 tests) 6250ms
 ✓ server/src/controllers/quiescenceDisconnectDrain.test.js (11 tests) 7950ms
 ✓ server/src/controllers/quiescenceRemediation2D1F.test.js (12 tests) 19132ms

 Test Files  6 passed (6)
      Tests  78 passed (78)
   Start at  23:23:35
   Duration  19.73s (tests 93%, import 6%, transform 2%)
```

---

## 4. Runtime & Dependency Environment

- **Node.js Runtime:** v20.x
- **OS Platform:** macOS Darwin 24.x (arm64)
- **MongoDB Driver:** `mongodb@6.20.0`
- **ODM Framework:** `mongoose@^8.24.10`
- **Replica Set Emulator:** `mongodb-memory-server` (Single-node WiredTiger `rs0`)
- **Test Runner:** `vitest@5.0.3`
- **HTTP Integration Harness:** `supertest@^6.3.4` with Express 4.x
