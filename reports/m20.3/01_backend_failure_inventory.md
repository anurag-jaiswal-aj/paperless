# 01 — Backend Failure Inventory

All 14 failing backend files from `npm run test:server` (91 files, 2071 tests: 77 passed, 14 failed; 2025 passed, 46 failed):

1. **7 Quiescence Contract-Drift Suites (23 failures):**
   - `quiescenceWatchdogRestart.test.js` (9), `quiescenceInitRace.test.js` (3), `quiescenceReliability.test.js` (3), `quiescenceWorkerRace.test.js` (3), `quiescenceService.test.js` (3), `quiescenceEventLoopStall.test.js` (1), `quiescenceHostSuspend.test.js` (1).
2. **7 Non-Quiescence Suites (23 failures, verified by fresh run: 7 failed, 23 failed | 173 passed of 196):**
   - `securityAuditIntegration.test.js` (5): standalone `MongoMemoryServer` instead of `MongoMemoryReplSet` → `503 Service Unavailable`.
   - `storageLifecycleMinioE2E.test.js` (1): requires live MinIO/Docker.
   - `durableS3OrphanRecovery.test.js` (10), `durableSubmissionReplicaSet.test.js` (2), `lifecycleRecovery.test.js` (2), `storageJournalIntegration.test.js` (2), `schemaIndexes.test.js` (1 — `forgotPassword` `findByIdAndUpdate` vs `user.save()`).
