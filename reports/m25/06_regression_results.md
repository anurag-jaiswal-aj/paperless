# M25 Regression Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Targeted 4 Client Suites** | `npx vitest run Dashboard.test.jsx FormBuilder.test.jsx Responses.test.jsx PublicForm.test.jsx` | **4/4 files, 97/97 tests passed** | `0` |
| **Full Client** | `npm run test:client` | **14/14 files, 169/169 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `2.24s`) | `0` |
| **Full Backend** | `npm run test:server` | **88/89 files, 2,048/2,049 tests passed** (1 transient `mongodb-memory-server` ephemeral port collision `Port "51488" already in use` in `quiescenceRemediation2D1F.test.js`, unrelated to M25) | `1` |
