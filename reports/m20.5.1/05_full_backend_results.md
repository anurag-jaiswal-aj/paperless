# 05 — Full Backend Results

- `npx vitest run --project server server/src/controllers/durableSubmissionReplicaSet.test.js server/src/controllers/storageJournalIntegration.test.js server/src/controllers/durableS3OrphanRecovery.test.js`: **3/3 files passed, 157/157 tests passed** (exit code 0, `MongoMemoryReplSet` + `s3Provider` spies).
- `durableSubmissionReplicaSet.test.js`: **19/19**; `storageJournalIntegration.test.js`: **26/26**; `durableS3OrphanRecovery.test.js`: **112/112**.
