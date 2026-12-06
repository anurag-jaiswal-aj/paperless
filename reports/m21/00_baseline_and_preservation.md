# M21 Baseline & Preservation

## 1. Protected File Verification

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (unchanged).
- Git state: No Git state-mutating commands were executed. Pre-existing staged, modified, untracked, and ignored work was preserved.

## 2. Fresh M21 Baseline Verification

Executed in `/Users/anurag/Developer/paperless`:
- `npm run test:client`: **14/14 files passed, 162/162 tests passed**
- `npm run test:reconciliation`: **2/2 files passed, 18/18 tests passed**
- `npm run lint`: **0 errors** (4 pre-existing warnings in `FormBuilder.jsx`)
- `npm run build:client`: **passed in 1.92s**

## 3. Carried-Forward Full-Backend Baseline (M20.5.2)

From `reports/m20.5.2/09_final_milestone_report.md`:
- `npm run test:server`: **82 passed | 9 failed** (91 files), **2,044 passed | 27 failed** (2,071 tests).
- Remaining 9 failed files:
  - 7 quiescence contract-drift suites (`quiescenceWatchdogRestart.test.js`, `quiescenceInitRace.test.js`, `quiescenceReliability.test.js`, `quiescenceWorkerRace.test.js`, `quiescenceService.test.js`, `quiescenceEventLoopStall.test.js`, `quiescenceHostSuspend.test.js`)
  - `lifecycleRecovery.test.js` (`RECOVERY_REQUIRED` contract drift)
  - `storageLifecycleMinioE2E.test.js` (requires live MinIO/Docker)
