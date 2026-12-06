# 01 — Complete Test Inventory

- **Total Discovered Test Files:** **105** (`14` in `client/src/`, `91` in `server/src/`).
- **Included in `vitest.config.mjs`:** **103** files (`14` client `jsdom` + `89` server `node`).
- **Excluded in `vitest.config.mjs`:** **2** files requiring live MinIO/S3 (`server/src/controllers/minioIntegration.test.js`, `server/src/services/S3StorageProviderMinioConformance.test.js`).
- **Client (`14`):** `CustomSelect.test.jsx`, `FilePreviewModal.test.jsx`, `Loader.test.jsx`, `M2AccessibilityAndUX.test.jsx`, `Navbar.test.jsx`, `Dashboard.test.jsx`, `ForgotPassword.test.jsx`, `FormBuilder.test.jsx`, `FormBuilderReorder.test.jsx`, `Login.test.jsx`, `PublicForm.test.jsx`, `ResetPassword.test.jsx`, `Responses.test.jsx`, `api.test.js`.
- **Server (`91`):** `config/` (2), `controllers/` (37), `middleware/` (7), `models/` (5), `server.test.js` (1), `services/` (15), `testUtils/` (1), `tests/causalFence/` (7), `utils/` (16).
