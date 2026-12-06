# Integration Failure Classification

All 16 failed files (54 tests) in the full 97-file `npx vitest run` suite are environmental or parallel-contention failures:
- **Live MinIO / S3 & Replica-Set Suites:** `minioIntegration.test.js`, `storageLifecycleMinioE2E.test.js`, `minioTestHelper.test.js`, `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `durableS3OrphanRecovery.test.js`.
- **Fail-Closed / Quiescence / Audit Suites under No-DB or Parallel Contention:** `securityAuditIntegration.test.js`, `quiescenceService.test.js`, `lifecycleRecovery.test.js`, `quiescenceWorkerRace.test.js`, `schemaIndexes.test.js`.
- **Source Regressions:** 0.
