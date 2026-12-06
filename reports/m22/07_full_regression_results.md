# M22 Full Regression Results

| Stage | Command | Result | Exit Code |
|---|---|---|---|
| **Stages A & B** | `npx vitest run` (7 quiescence suites + `lifecycleRecovery.test.js`) | **8/8 files passed, 84/84 tests passed** | `0` |
| **Stage C (Full Backend)** | `npm run test:server` | **88/89 files passed, 2,048/2,049 tests passed** (`quiescenceDisconnectDrain.test.js:190` timing flake under full-suite CPU load) | `1` |
| **Stage C (Isolated Re-run)** | `npx vitest run server/src/controllers/quiescenceDisconnectDrain.test.js` | **1/1 file passed, 11/11 tests passed** | `0` |
| **Stage D (Client)** | `npm run test:client` | **14/14 files passed, 162/162 tests passed** | `0` |
| **Stage D (Reconciliation)** | `npm run test:reconciliation` | **2/2 files passed, 18/18 tests passed** | `0` |
| **Stage E (Lint)** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Stage E (Client Build)** | `npm run build:client` | **Passed** (`vite build` in `3.90s`) | `0` |
