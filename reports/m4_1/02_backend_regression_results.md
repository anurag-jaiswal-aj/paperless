# 02 — Backend Regression Results (M4.1)

- `npx vitest run server/src/controllers/formController.test.js server/src/controllers/responseController.test.js`:
  - **Exit Code:** `0`
  - **Result:** **2/2 files, 215/215 tests passed** (`76/76` `formController.test.js`, `139/139` `responseController.test.js`) in `25.56s` (mocked unit/controller + `MongoMemoryServer`, no real MinIO).
