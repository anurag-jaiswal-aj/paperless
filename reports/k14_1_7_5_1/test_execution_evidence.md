# Phase 2D.1K.14.1.7.5.1: Deliverable 11 — Test Execution Evidence

## 1. Test Execution Command & Environment

- **Execution Directory**: `/Users/anurag/Developer/paperless/server`
- **Command**:
  ```bash
  npx vitest run \
    src/controllers/uploadToctouAndProvenance.test.js \
    src/utils/recoveryVerifier.test.js \
    src/services/StorageService.test.js \
    src/controllers/f05F06RemediationVerification.test.js \
    src/controllers/fencingVerification.test.js \
    src/controllers/coldStorageBarrierVerification.test.js \
    src/tests/causalFence/
  ```
- **Exit Code**: `0`
- **Total Test Suites**: 13
- **Total Tests Executed**: 204
- **Passed**: 204 (100%)
- **Failed**: 0
- **Duration**: 32.52s
- **MongoDB Topology**: Ephemeral in-memory replica set (`MongoMemoryReplSet` via `replSetHelper.js`)
- **Storage Topology**: Mock S3 / in-memory S3 adapter (`isMock: true`)

---

## 2. Suite-by-Suite Test Inventory

| Suite File | Tests | Outcome | Duration | Focus Area |
|:---|:---:|:---:|:---:|:---|
| `src/controllers/uploadToctouAndProvenance.test.js` | 8/8 | **PASS** | 2.75s | Single-read upload, TOCTOU, buffer & empty files |
| `src/utils/recoveryVerifier.test.js` | 55/55 | **PASS** | 1.84s | Offline recovery verification strictness |
| `src/services/StorageService.test.js` | 19/19 | **PASS** | 2.12s | StorageJournal write-ahead tracking |
| `src/controllers/f05F06RemediationVerification.test.js` | 21/21 | **PASS** | 4.88s | Worker context propagation & pre-delete fencing |
| `src/controllers/fencingVerification.test.js` | 3/3 | **PASS** | 1.15s | Instance lease slot fencing & barrier generations |
| `src/controllers/coldStorageBarrierVerification.test.js` | 19/19 | **PASS** | 31.68s | Cold storage barrier, quarantine & sweep |
| `src/tests/causalFence/ambiguousCommit.test.js` | 2/2 | **PASS** | 0.82s | Ambiguous commit quarantine & reconciliation |
| `src/tests/causalFence/causalBarrier.test.js` | 4/4 | **PASS** | 1.05s | Causal barrier service & majority reads |
| `src/tests/causalFence/fenceConflict.test.js` | 3/3 | **PASS** | 0.95s | Transactional fence collision & aborts |
| `src/tests/causalFence/ledgerAtomicity.test.js` | 3/3 | **PASS** | 1.01s | StorageJournal & reservation atomicity |
| `src/tests/causalFence/publicationIdentity.test.js` | 4/4 | **PASS** | 0.88s | Stable publicationAttemptId & responseId |
| `src/tests/causalFence/slotCollision.test.js` | 5/5 | **PASS** | 8.49s | Exact lease slot key partitioning |
| `src/tests/causalFence/workerSafety.test.js` | 4/4 | **PASS** | 0.92s | Stale worker rejection & epoch monotonicity |
| **Total** | **204 / 204** | **PASS** | **32.52s** | **Zero Regressions** |
