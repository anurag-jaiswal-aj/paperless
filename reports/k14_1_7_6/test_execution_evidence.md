# Phase 2D.1K.14.1.7.6: Deliverable 13 — Test Execution Evidence

## 1. Test Battery Invocation

- **Target Directory**: `/Users/anurag/Developer/paperless/server`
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
- **Duration**: 32.46s
- **Suites Passed**: 13/13 (100%)
- **Tests Passed**: 209/209 (100%)
- **Failed Tests**: 0
- **Skipped Tests**: 0

## 2. Suite Breakdown

| Test Suite | Tests Passed | Duration |
|:---|:---:|:---:|
| `uploadToctouAndProvenance.test.js` | 13/13 | 2.90s |
| `StorageService.test.js` | 46/46 | 0.13s |
| `f05F06RemediationVerification.test.js` | 21/21 | 2.85s |
| `fencingVerification.test.js` | 8/8 | 1.95s |
| `coldStorageBarrierVerification.test.js` | 19/19 | 31.57s |
| `causalBarrier.test.js` | 4/4 | 8.74s |
| `ambiguousCommit.test.js` | 2/2 | 1.85s |
| `fenceConflict.test.js` | 3/3 | 1.82s |
| `ledgerAtomicity.test.js` | 3/3 | 1.80s |
| `publicationIdentity.test.js` | 4/4 | 1.85s |
| `slotCollision.test.js` | 5/5 | 1.88s |
| `workerSafety.test.js` | 4/4 | 1.80s |
| `recoveryVerifier.test.js` | 77/77 | 0.42s |
| **Total** | **209 / 209** | **32.46s** |

## 3. Linter Execution Evidence

- **Command**: `npm run lint`
- **Exit Code**: `0`
- **Output**: 0 errors, 0 warnings across `client/src` and `server/src`.
