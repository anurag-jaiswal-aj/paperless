# 09 — Deferred Failures and Limitations

- **3 Upload Mock-Bypass Suites (`durableS3OrphanRecovery.test.js`, `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`):** Mocks bypass `StorageJournal` creation; require updating their `storageService` mocks to emit `StorageJournal` records.
- **`lifecycleRecovery.test.js` & 7 Quiescence Suites:** Assert pre-hardening `NORMAL`/`QUIESCED` contract instead of `RECOVERY_REQUIRED`.
- **`storageLifecycleMinioE2E.test.js`:** Requires live MinIO/Docker.
