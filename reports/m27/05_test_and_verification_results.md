# M27 Test & Verification Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **M27 Backup & Config Tests** | `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/configHardening.test.js` | **2/2 files, 12/12 tests passed** (mocked adapters & static checks) | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |
| **Client Build** | `npm run build:client` | **Passed** (`vite build` in `2.98s`) | `0` |

*Note: Full `npm run test:server` and live Docker/MinIO/MongoDB backup/restore were not executed in M27 (no production/Docker mutations allowed).*
