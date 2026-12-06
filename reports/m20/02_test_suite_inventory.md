# 02 — Test Suite Inventory

- **Frontend (`client/src/`)**: 14 test files (`jsdom` via `client/vitest.config.js`), 162 tests.
- **Backend (`server/src/`)**: Unit, controller, and reconciliation suites (`node` via `vitest.config.mjs` `server` project).
- **External-Service Suites**: `minioIntegration.test.js` and `S3StorageProviderMinioConformance.test.js` require a live MinIO/S3 instance and are explicitly excluded from the default `server` project.
