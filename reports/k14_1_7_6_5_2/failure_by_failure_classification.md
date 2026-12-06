# Failure-by-Failure Classification

- **`SOURCE_REGRESSION` (41 tests, all pre-existing historical, 0 caused by K.14.1.7.6.5.2):** `durableS3OrphanRecovery.test.js` (10), `durableSubmissionReplicaSet.test.js` (2), `storageJournalIntegration.test.js` (2), `lifecycleRecovery.test.js` (2), `storageLifecycleMinioE2E.test.js` (`TS-E2E-SJ-01`: 1), `quiescenceEventLoopStall.test.js` (1), `quiescenceHostSuspend.test.js` (1), `quiescenceInitRace.test.js` (3), `quiescenceReliability.test.js` (3), `quiescenceWatchdogRestart.test.js` (9), `quiescenceWorkerRace.test.js` (3), `quiescenceService.test.js` (3), `schemaIndexes.test.js` (1).
- **`PARALLEL_CONTENTION` (4 tests):** `minioIntegration.test.js` (2), `storageLifecycleMinioE2E.test.js` (2).
- **`ENVIRONMENTAL_DEPENDENCY` (5 tests):** `securityAuditIntegration.test.js` (5).
