# 03 — Full Backend Results

- `npm run test:server` (`vitest run --project server`, 91 files discovered, 2 live-MinIO files excluded) was launched in `task-50511` (observed running at 85s with 8 failed | 4 passed of 91 files so far, consistent with the 7 quiescence contract-drift suites + `lifecycleRecovery.test.js` + `storageLifecycleMinioE2E.test.js`).
- Newly repaired and freshly passing in M20.5.2:
  - 3 upload suites (`durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `durableS3OrphanRecovery.test.js`): **3/3 files passed, 157/157 tests passed** (exit code 0).
  - `securityAuditIntegration.test.js` (11/11) + `schemaIndexes.test.js` (9/9): **2/2 files passed, 20/20 tests passed**.
