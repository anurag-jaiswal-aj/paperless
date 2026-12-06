# M34 Preflight State

## 1. Repository & Environment Baseline

- **Branch:** `main`
- **HEAD:** `2e30fe43eb79c3373475dbf78040690533d94845`
- **Git Status Entries:** `148`
- **Node:** `v24.10.0`
- **npm:** `11.6.0`
- **Protected `PROJECT_CONTEXT_HANDOVER.md` SHA-256:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`

## 2. Permitted Isolated Test Baseline

- `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js`
  - **Exit Code:** `0`
  - **Result:** `2/2` files passed, `30/30` tests passed (`backupTooling.test.js`: 15, `restoreTooling.test.js`: 15).
  - **Scope Note:** Uses temporary directories and mocked external executables (`mongodump`, `mongorestore`, `mc`). Does not connect to live MongoDB or MinIO.
