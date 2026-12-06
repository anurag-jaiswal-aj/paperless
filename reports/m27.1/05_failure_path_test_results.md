# M27.1 Failure-Path Test Results

| Suite | Command | Result | Exit Code |
|---|---|---|---|
| **Backup, Restore & Config** | `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js server/src/services/configHardening.test.js` | **3/3 files, 26/26 tests passed** (`backupTooling`: 12/12, `restoreTooling`: 11/11, `configHardening`: 3/3) | `0` |
| **Reconciliation** | `npm run test:reconciliation` | **2/2 files, 18/18 tests passed** | `0` |
| **Lint** | `npm run lint` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) | `0` |

*Note: All backup/restore tests used mocked command/fetch adapters and temporary local directories; no real `mongodump`, `mongorestore`, `mc`, or Docker services were executed.*
