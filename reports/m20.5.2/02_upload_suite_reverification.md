# 02 — Upload Suite Reverification

Fresh run of `npx vitest run --project server server/src/controllers/durableSubmissionReplicaSet.test.js server/src/controllers/storageJournalIntegration.test.js server/src/controllers/durableS3OrphanRecovery.test.js`:
- **Exit Code:** `0`
- **Result:** **3/3 files passed, 157/157 tests passed** (`durableSubmissionReplicaSet.test.js` 19/19, `storageJournalIntegration.test.js` 26/26, `durableS3OrphanRecovery.test.js` 112/112).
- Real `StorageService` + `StorageJournal` + `MongoMemoryReplSet` + deterministic `s3Provider` spies.
