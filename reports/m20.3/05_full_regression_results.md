# 05 — Full Regression Results

- `npm run test:server`: 91 files discovered, **77 passed, 14 failed** (**2025 passed, 46 failed** of 2071 tests).
- 4-suite core backend & reconciliation regression: **4/4 files passed, 252/252 tests passed** (exit code 0, `MongoMemoryReplSet` + mocked `storageAdapter`).
- `npm run test:client`: **14/14 files passed, 162/162 tests passed** (exit code 0).
- `npm run test:reconciliation`: **2/2 files passed, 18/18 tests passed** (exit code 0).
- `npm run lint`: **0 errors**, 4 pre-existing warnings in `FormBuilder.jsx` (exit code 0).
- `npm run build:client`: **passed** (exit code 0).
