# M61.1 — Regression and Verification Results

- **`npm run test:client`:** **15/15 test files passed, 173/173 tests passed** (exit `0`).
- **`npm run build:client`:** **Passed** (`vite build`, exit `0`).
- **`npx vitest run --project server server/src/controllers/formTheme.test.js`:** **1/1 test file passed, 5/5 tests passed** (exit `0`).
- **`npm run test:server`:** **99/100 test files passed, 2174/2176 tests passed** (the 2 failures in `replicateTooling.test.js` are pre-existing CWD-relative path checks `../backup/package.json` when run from repo root).
- **`git diff --check`:** **Passed** (exit `0`).
