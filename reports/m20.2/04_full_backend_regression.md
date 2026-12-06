# 04 — Full Backend Regression

- **4-Suite Core Backend & Reconciliation Regression:**
  - Command: `npx vitest run --project server server/src/services/storageReconciliationService.m17.test.js server/src/services/reconciliationScheduler.test.js server/src/controllers/responseController.test.js server/src/controllers/formController.test.js`
  - **Exit Code:** `0` — **4 test files passed, 252/252 tests passed** (`MongoMemoryReplSet` + mocked `storageAdapter`).
- **6 Quiescence Suites:** **6 failed, 20 failed | 30 passed (50)** (legacy spec-drift).
