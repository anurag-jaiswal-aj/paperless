# M30 Release Verification Results

| Check | Command | Exit Code | Result |
|---|---|---|---|
| **Lint** | `npm run lint` | `0` | **0 errors**, 4 pre-existing warnings (`FormBuilder.jsx`) |
| **Format Check** | `npm run format:check` | `1` | **FAIL** — Prettier style issues in 118 files |
| **Client Suite** | `npm run test:client` | `0` | **14/14 files, 169/169 tests passed** (`4.72s`, `jsdom` mocked) |
| **Backend Suite** | `npm run test:server` | `1` | **93/94 files, 2,088/2,089 tests passed** (`195.85s`; `storageJournalIntegration.test.js:1051` `D01` expected `200`, got `503`) |
| **Config Hardening** | `npx vitest run --project server server/src/services/configHardening.test.js` | `0` | **1/1 file, 3/3 tests passed** |
| **Reconciliation** | `npm run test:reconciliation` | `0` | **2/2 files, 18/18 tests passed** (`4.21s`) |
| **Client Build** | `npm run build:client` | `0` | **Passed** (`vite build` in `1.61s`) |

*Live Docker Compose, live MinIO (`test:minio`), and live backup/restore were not executed.*
