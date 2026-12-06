# 05 — CI Coverage Audit

Updated `.github/workflows/ci.yml` to include the 3 newly-passing deterministic upload suites (`durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `durableS3OrphanRecovery.test.js`) + `securityAuditIntegration.test.js` + `schemaIndexes.test.js` alongside the 4-suite core backend regression (`252/252`) and `npm run test:client` (`162/162`).
Live MinIO suites (`minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`) and legacy spec-drift quiescence suites remain outside CI.
