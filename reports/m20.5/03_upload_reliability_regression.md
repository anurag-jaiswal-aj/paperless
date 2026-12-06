# 03 — Upload Reliability Regression

- `durableSubmissionReplicaSet.test.js`: **19/19 passed** (exit code 0), covering successful uploads, rollback on failure before DB commit, `AUD-TEST-02` partial promotion/abort/late-copy races, and idempotency.
- `responseController.test.js` idempotency & `maxResponses` safeguards: **4/4 passed**.
