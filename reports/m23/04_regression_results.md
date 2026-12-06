# M23 Regression Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Targeted PublicForm** | `npx vitest run client/src/pages/PublicForm.test.jsx` | **14/14 tests passed** | `0` |
| **Full Client** | `npm run test:client` | **14/14 files, 164/164 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `3.02s`) | `0` |
| **Full Backend** | `npm run test:server` | **88/89 files, 2,048/2,049 tests passed** (1 pre-existing 11ms clock-skew flake in `quiescenceService.test.js:255`, unrelated to M23) | `1` |
