# M33 Integrated Verification Results

## Verification Matrix

| Check | Command | Exit Code | Result | Duration |
| :--- | :--- | :--- | :--- | :--- |
| Backup & Restore & Docker | `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js server/src/config/dockerNetworkConnectivity.test.js` | `0` | **3/3 files, 77/77 tests passed** (`15 + 15 + 47`, `0` skipped) | `11.86s` |
| Formatting Gate | `npm run format:check` | `0` | **PASSED** | — |
| Lint | `npm run lint` | `0` | **PASSED** (`0` errors, `4` pre-existing warnings) | — |
| Client Tests | `npm run test:client` | `0` | **14/14 files, 169/169 tests passed** | — |
| Reconciliation Tests | `npm run test:reconciliation` | `0` | **2/2 files, 18/18 tests passed** | — |
| Client Build | `npm run build:client` | `0` | **PASSED** | `2.91s` |
| Full Backend Suite | `npm run test:server` | `1` | **92/94 files passed, 2,094/2,096 passed** (2 timing-sensitive flakes under parallel load) | `259.55s` |
| Isolated Re-run of 2 Flaked Suites | `npx vitest run --project server server/src/controllers/durableS3OrphanRecovery.test.js server/src/controllers/responseController.test.js` | `0` | **2/2 files, 263/263 tests passed** (`112 + 151`) | `35.80s` |
