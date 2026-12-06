# Deliverable 15: `test_execution_evidence.md`
# Phase 2D.1K.14.1.7.1 — Independent Test Execution Evidence

**Document ID:** `test_execution_evidence.md`  
**Phase:** 2D.1K.14.1.7.1 (Independent Implementation Closure & Recovery Safety Audit)  
**Audit Timestamp:** 2026-11-25T09:48:29+05:30  
**Status:** `TEST-VERIFIED`  

---

## 1. Execution Summary

| Test Scope | Command | Exit Code | Files | Tests | Result | Notes |
|---|---|---|---|---|---|---|
| **Dedicated Causal Fence Suites** | `npm test -- server/src/tests/causalFence/` | `0` | 7/7 passed | 25/25 passed | **PASS** | `MongoMemoryReplSet` (`count: 1`, WiredTiger); mocked S3/express |
| **6 Regression Suites (Parallel)** | `npm test -- server/src/utils/dbTransaction.test.js ... standaloneFailClosed.test.js` | `1` | 5/6 passed | 77/78 passed | **1 FAIL** | `quiescenceDisconnectDrain.test.js` Scenario 10 failed (`docInserted` `false` after `sleep(250)`) under parallel CPU load |
| **Recovery + Cold Storage + Drain (Parallel)** | `npm test -- server/src/controllers/quiescenceDisconnectDrain.test.js server/src/controllers/coldStorageBarrierVerification.test.js server/src/utils/recoveryVerifier.test.js` | `1` | 2/3 passed | 98/99 passed | **1 FAIL** | `recoveryVerifier.test.js` 69/69 PASS; `coldStorageBarrierVerification.test.js` 19/19 PASS; `quiescenceDisconnectDrain.test.js` Scenario 7 failed (`getInFlightMutationCount()` `2` vs `3` after `sleep(40)`) |
| **Drain Suite (Isolated)** | `npm test -- server/src/controllers/quiescenceDisconnectDrain.test.js` | `0` | 1/1 passed | 11/11 passed | **PASS** | All 11 scenarios pass when run without concurrent replica-set contention |

---

## 2. Detailed Suite Verification

### A. Causal Fence Suites (`server/src/tests/causalFence/`) — 25/25 PASS (`17.48s`)
- `slotCollision.test.js`: 5/5 PASS
- `fenceConflict.test.js`: 3/3 PASS
- `causalBarrier.test.js`: 4/4 PASS
- `ambiguousCommit.test.js`: 2/2 PASS
- `publicationIdentity.test.js`: 4/4 PASS
- `ledgerAtomicity.test.js`: 3/3 PASS
- `workerSafety.test.js`: 4/4 PASS

### B. Regression & Recovery Suites
- `server/src/utils/dbTransaction.test.js`: 17/17 PASS
- `server/src/controllers/standaloneFailClosed.test.js`: 4/4 PASS
- `server/src/controllers/f05F06RemediationVerification.test.js`: 21/21 PASS
- `server/src/controllers/fencingVerification.test.js`: 13/13 PASS
- `server/src/controllers/quiescenceRemediation2D1F.test.js`: 12/12 PASS
- `server/src/controllers/coldStorageBarrierVerification.test.js`: 19/19 PASS
- `server/src/utils/recoveryVerifier.test.js`: 69/69 PASS
- `server/src/controllers/quiescenceDisconnectDrain.test.js`: 11/11 PASS in isolation; 10/11 PASS under parallel Vitest worker load (timing-sensitive `sleep(40)` / `sleep(250)` assertions).

---

## 3. Topology & Mocking Boundaries (`SOURCE-VERIFIED`)

1. **MongoDB Topology in Tests:** Single-node `MongoMemoryReplSet` (`count: 1, storageEngine: 'wiredTiger'`). Cannot empirically prove multi-node replication lag, network partition `wtimeout`, or real primary stepdown elections.
2. **MinIO / S3 Topology in Tests:** No live MinIO container running (`docker ps` failed: Docker daemon stopped). S3 operations in `causalFence` suites are mocked (`vi.spyOn(storageService, ...)`).
3. **Mocked Transaction Injection:** `ambiguousCommit.test.js` Test 4.2 mocks `mongoose.startSession` (`withTransaction`) to inject `MongoNetworkTimeoutError` after calling `realSession.abortTransaction()`, and `causalBarrier.test.js` Test 3.4 mocks `AppWorker.findOneAndUpdate` to inject `MongoWriteConcernError`.
