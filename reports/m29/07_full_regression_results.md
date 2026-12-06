# M29 Full Regression Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Targeted Quiescence** | `npx vitest run --project server server/src/controllers/quiescenceDisconnectDrain.test.js server/src/controllers/quiescenceSafetyRemediation.test.js` | **2/2 files, 27/27 tests passed** (`6.54s`) | `0` |
| **Full Backend (Run 1)** | `npm run test:server` | **94/94 files, 2,089/2,089 tests passed** (`209.56s`) | `0` |
| **Full Backend (Run 2)** | `npm run test:server` | **94/94 files, 2,089/2,089 tests passed** (`186.38s`) | `0` |
| **Full Client** | `npm run test:client` | **14/14 files, 169/169 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build`) | `0` |
