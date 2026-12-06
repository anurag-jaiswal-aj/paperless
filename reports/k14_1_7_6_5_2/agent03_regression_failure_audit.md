# Agent C — Broader Regression Failure Audit

**Agent ID:** `b9fdc200-9ade-4274-a20e-e73ced4e4499`
**Mode:** Strictly Read-Only Inspection

Full `npx vitest run` (97 files, 2,141 tests, 281.64s): `82 passed | 15 failed` files (`2,091 passed | 50 failed` tests).
- `SOURCE_REGRESSION` (pre-existing historical, NOT caused by K.14.1.7.6.5.2): 41 tests (`durableS3OrphanRecovery.test.js` 10, `durableSubmissionReplicaSet.test.js` 2, `storageJournalIntegration.test.js` 2, `lifecycleRecovery.test.js` 2, `storageLifecycleMinioE2E.test.js` 1, `quiescenceEventLoopStall.test.js` 1, `quiescenceHostSuspend.test.js` 1, `quiescenceInitRace.test.js` 3, `quiescenceReliability.test.js` 3, `quiescenceWatchdogRestart.test.js` 9, `quiescenceWorkerRace.test.js` 3, `quiescenceService.test.js` 3, `schemaIndexes.test.js` 1).
- `PARALLEL_CONTENTION`: 4 tests (`minioIntegration.test.js` 2 — passed 17/17 in isolation; `storageLifecycleMinioE2E.test.js` 2 — passed in isolation).
- `ENVIRONMENTAL_DEPENDENCY`: 5 tests (`securityAuditIntegration.test.js` 5 — `ReplicaSetRequiredError: observed topology: "Single"`).
