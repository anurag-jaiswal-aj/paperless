# 09 — Deferred Failures and Limitations

- `storageJournalIntegration.test.js` (`U02` duplicate `operationId` in test setup), `durableS3OrphanRecovery.test.js` (`Remediation Test 1` & `Fail-Closed Fencing Test E`).
- Tests use deterministic `s3Provider` spies rather than live MinIO/S3.
