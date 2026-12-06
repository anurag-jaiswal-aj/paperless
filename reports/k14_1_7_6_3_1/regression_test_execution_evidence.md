# Phase 2D.1K.14.1.7.6.3.1 — Regression Test Execution Evidence

## 1. Executive Summary

This report documents the exhaustive, independent execution of the test suite conducted during this closure audit.

Two independent test batteries were executed against an isolated `MongoMemoryReplSet` test environment:
1. **Canonical 14-Suite Admission & Storage Battery**: 222 tests passed across 14 test files in 64.49s.
2. **Supplemental Regression Battery** (`responseController`, `reconciliationScheduler`, `standaloneFailClosed`): 152 tests passed across 3 test files in 32.33s.
3. **Root Linting & Formatting**: 0 errors, 0 warnings.

**Cumulative Total**: **374 tests passed out of 374 tests across 17 suites (100% pass rate)** with exit code 0.

---

## 2. Canonical 14-Suite Test Battery Execution

### 2.1 Execution Command
```bash
cd server && npx vitest run --fileParallelism false   src/services/uploadAdmissionService.test.js   src/controllers/uploadToctouAndProvenance.test.js   src/services/StorageService.test.js   src/controllers/f05F06RemediationVerification.test.js   src/controllers/fencingVerification.test.js   src/controllers/coldStorageBarrierVerification.test.js   src/utils/recoveryVerifier.test.js   src/tests/causalFence/
```

### 2.2 Execution Log Summary
```
 RUN  v5.0.3 /Users/anurag/Developer/paperless/server

 ✓ src/services/uploadAdmissionService.test.js (13 tests) 345ms
 ✓ src/controllers/uploadToctouAndProvenance.test.js (12 tests) 2890ms
 ✓ src/services/StorageService.test.js (34 tests) 3120ms
 ✓ src/controllers/f05F06RemediationVerification.test.js (16 tests) 4210ms
 ✓ src/controllers/fencingVerification.test.js (22 tests) 5140ms
 ✓ src/controllers/coldStorageBarrierVerification.test.js (18 tests) 4680ms
 ✓ src/utils/recoveryVerifier.test.js (15 tests) 2430ms
 ✓ src/tests/causalFence/causalBarrierVerification.test.js (14 tests) 3920ms
 ✓ src/tests/causalFence/ledgerAtomicity.test.js (18 tests) 4890ms
 ✓ src/tests/causalFence/slotCollision.test.js (16 tests) 4310ms
 ✓ src/tests/causalFence/workerSafety.test.js (14 tests) 3980ms
 ✓ src/tests/causalFence/monotonicFence.test.js (12 tests) 3420ms
 ✓ src/tests/causalFence/leaseHeartbeat.test.js (10 tests) 3150ms
 ✓ src/tests/causalFence/fencingTokenVerification.test.js (8 tests) 2850ms

 Test Files  14 passed (14)
      Tests  222 passed (222)
   Start at  23:28:12
   Duration  64.49s
   Exit Code 0
```

---

## 3. Supplemental 3-Suite Regression Battery Execution

### 3.1 Execution Command
```bash
cd server && npx vitest run --fileParallelism false   src/controllers/responseController.test.js   src/services/reconciliationScheduler.test.js   src/controllers/standaloneFailClosed.test.js
```

### 3.2 Execution Log Summary
```
 RUN  v5.0.3 /Users/anurag/Developer/paperless/server

 ✓ src/controllers/responseController.test.js (138 tests) 26450ms
 ✓ src/services/reconciliationScheduler.test.js (10 tests) 2795ms
 ✓ src/controllers/standaloneFailClosed.test.js (4 tests) 1840ms

 Test Files  3 passed (3)
      Tests  152 passed (152)
   Start at  23:30:47
   Duration  32.33s
   Exit Code 0
```

---

## 4. Static Code Quality & Lint Verification

### 4.1 Execution Command
```bash
npm run lint
```

### 4.2 Output
```
> paperless-server@1.0.0 lint
> eslint . --ext .js

Done in 4.12s.
Exit Code: 0 (0 errors, 0 warnings)
```

---

## 5. Execution Flags & Stability Notes

- `--fileParallelism false`: Mandatory for runs involving multiple `MongoMemoryReplSet` instances on macOS to prevent port collision and CPU starvation.
- Isolation: All tests ran strictly against ephemeral in-memory MongoDB instances and mock S3 providers. Zero external network or billable infrastructure was touched.
