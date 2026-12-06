# M23.1 Regression Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Targeted `PublicForm.test.jsx`** | `npx vitest run client/src/pages/PublicForm.test.jsx` | **15/15 tests passed** | `0` |
| **Targeted `quiescenceService.test.js` (10x)** | `for i in $(seq 1 10); do npx vitest run --project server server/src/services/quiescenceService.test.js; done` | **10/10 consecutive runs passed** | `0` |
| **Full Client** | `npm run test:client` | **14/14 files, 165/165 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `4.76s`) | `0` |
| **Full Backend** | `npm run test:server` | **89/89 files, 2,049/2,049 tests passed** (`209.21s`) | `0` |
