# M35 Regression Verification Results

| Check | Command | Exit Code | Result | Duration |
| :--- | :--- | :--- | :--- | :--- |
| Backup Tooling Tests | `npx vitest run --project server server/src/services/backupTooling.test.js` | `0` | **19/19 passed** (`0` skipped) | — |
| Restore Tooling Tests | `npx vitest run --project server server/src/services/restoreTooling.test.js` | `0` | **20/20 passed** (`0` skipped) | — |
| Formatting Gate | `npm run format:check` | `0` | **PASSED** | — |
| Lint | `npm run lint` | `0` | **PASSED** (`0` errors, `4` pre-existing warnings) | — |
| Client Tests | `npm run test:client` | `0` | **14/14 files, 169/169 tests passed** | — |
| Reconciliation Tests | `npm run test:reconciliation` | `0` | **2/2 files, 18/18 tests passed** | — |
| Client Build | `npm run build:client` | `0` | **PASSED** | `2.75s` |
| Full Backend Suite | `npm run test:server` | `1` | **93/94 files passed, 2,104/2,105 passed** (1 timing flake: `durableS3OrphanRecovery.test.js:3880`) | `257.88s` |
| Isolated Re-run of Flaked Suite | `npx vitest run --project server server/src/controllers/durableS3OrphanRecovery.test.js` | `0` | **112/112 passed** (`0` skipped) | `16.33s` |
