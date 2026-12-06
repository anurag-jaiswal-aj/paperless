# 06 — CI Coverage Review

- `.github/workflows/ci.yml` runs `npm run lint`, `npm run build:client`, `npm run test:client` (162/162), and the 4-suite core backend/reconciliation regression (252/252).
- `securityAuditIntegration.test.js` and `schemaIndexes.test.js` now pass and are safe for CI inclusion.
- `durableS3OrphanRecovery.test.js`, `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `lifecycleRecovery.test.js`, and the 7 quiescence suites remain outside CI due to mock-bypass / contract drift.
