# 08 — Final Regression and Preservation

- `npm run test:client`: **14 test files passed, 162/162 tests passed** (exit code 0).
- `npm run test:reconciliation`: **2 test files passed, 18/18 tests passed** (exit code 0).
- `npx vitest run --project server server/src/services/storageReconciliationService.m17.test.js server/src/services/reconciliationScheduler.test.js server/src/controllers/responseController.test.js server/src/controllers/formController.test.js`: **4 test files passed, 252/252 tests passed** (exit code 0).
- `npm run lint`: **0 errors**, 4 pre-existing warnings in `FormBuilder.jsx` (exit code 0).
- `npm run build:client`: **passed** (exit code 0).
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (untouched).
