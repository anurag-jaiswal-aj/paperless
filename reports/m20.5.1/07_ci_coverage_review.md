# 07 — CI Coverage Review

All three upload/storage suites (`durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `durableS3OrphanRecovery.test.js`) now pass deterministically without live MinIO/Docker and are safe for CI inclusion alongside `test:client` and the 4-suite core backend regression.
