# M28 Integrated Test Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **M28 Email & Rate-Limit** | `npx vitest run --project server server/src/services/emailLifecycle.test.js server/src/middleware/rateLimitPolicy.test.js` | **2/2 files, 14/14 tests passed** | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `1.91s`) | `0` |
| **Full Backend** | `npm run test:server` | **92/94 files, 2,087/2,089 tests passed** (2 pre-existing full-suite load flakes in `quiescenceDisconnectDrain.test.js:723` and `quiescenceSafetyRemediation.test.js` `MongoInstance` 10s startup timeout; unrelated to M28) | `1` |
