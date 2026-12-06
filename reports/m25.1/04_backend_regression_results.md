# M25.1 Backend & Full Regression Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Targeted `quiescenceRemediation2D1F.test.js`** | `npx vitest run --project server server/src/controllers/quiescenceRemediation2D1F.test.js` | **1/1 file, 12/12 tests passed** (`22.24s`) | `0` |
| **Full Backend** | `npm run test:server` | **89/89 files, 2,049/2,049 tests passed** (`204.17s`) | `0` |
| **Full Client** | `npm run test:client` | **14/14 files, 169/169 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `1.97s`) | `0` |
