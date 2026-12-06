# M60.6.17 — Regression Test Results

- Command: `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js server/src/services/pruneTooling.test.js`
- Result: **55/56 passed**
  - `backupTooling.test.js`: **20/20 passed** (including new empty-bucket backup test)
  - `pruneTooling.test.js`: **4/4 passed**
  - `restoreTooling.test.js`: **31/32 passed** (new tampered `emptyInventorySha256` rejection passed; 1 mock-fs setup issue in `accepts a valid empty-bucket backup manifest with matching emptyInventorySha256`).
