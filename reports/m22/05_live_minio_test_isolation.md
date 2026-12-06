# M22 Live-MinIO Test Isolation

## 1. Vitest Project Boundaries (`vitest.config.mjs`)

- Excluded all four live-MinIO/Docker suites from the default `server` project:
  - `server/src/controllers/minioIntegration.test.js`
  - `server/src/services/S3StorageProviderMinioConformance.test.js`
  - `server/src/controllers/storageLifecycleMinioE2E.test.js`
  - `server/src/testUtils/minioTestHelper.test.js`
- Added a dedicated `server-minio` project in `vitest.config.mjs` targeting those four files (`environment: 'node'`, `globals: true`, `hookTimeout: 45000`, `testTimeout: 30000`).

## 2. Explicit Execution & Documentation

- Added `"test:minio": "vitest run --project server-minio"` to `package.json`.
- Updated `docs/TESTING.md` under `Common Commands` and `External Infrastructure Suites` to document `npm run test:minio` and list all four excluded live-MinIO suites.
