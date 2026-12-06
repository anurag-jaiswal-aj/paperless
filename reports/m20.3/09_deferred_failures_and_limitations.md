# 09 — Deferred Failures and Limitations

- **7 Quiescence Contract-Drift Suites (23 failures):** Require updating test assertions to `RECOVERY_REQUIRED` fail-closed semantics.
- **7 Non-Quiescence Suites (23 failures):** `securityAuditIntegration.test.js` (needs `MongoMemoryReplSet`), `storageLifecycleMinioE2E.test.js` (needs MinIO), `durableS3OrphanRecovery.test.js`, `durableSubmissionReplicaSet.test.js`, `lifecycleRecovery.test.js`, `storageJournalIntegration.test.js`, `schemaIndexes.test.js`.
