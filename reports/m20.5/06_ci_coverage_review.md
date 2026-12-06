# 06 — CI Coverage Review

- `durableSubmissionReplicaSet.test.js` (19/19) is now safe for CI inclusion alongside `test:client` (162/162) and the 4-suite core backend regression (252/252).
- `storageJournalIntegration.test.js` (`U02`) and `durableS3OrphanRecovery.test.js` (`Remediation Test 1`, `Fail-Closed Fencing Test E`) remain out of CI until their remaining 3 test-harness issues are resolved.
