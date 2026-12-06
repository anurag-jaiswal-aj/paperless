# 02 — Upload Suite Harness Remediation

- **`durableSubmissionReplicaSet.test.js`:** Switched `beforeEach` and `AUD-TEST-02 Test B` spies from `storageService` to `s3Provider` → **19/19 passed** (exit code 0).
- **`storageJournalIntegration.test.js`:** Switched `beforeAll` `faultAdapter` spies from `storageService` to `s3Provider` → `U01` and `U03` now pass (**25/26 passed**; `U02` hits `E11000` on manual pre-inserted `operationId`).
- **`durableS3OrphanRecovery.test.js`:** Switched `beforeEach` and `Remediation Test 1` spies from `storageService` to `s3Provider` → **110/112 passed** (`Remediation Test 1` and `Fail-Closed Fencing Test E` remain).
