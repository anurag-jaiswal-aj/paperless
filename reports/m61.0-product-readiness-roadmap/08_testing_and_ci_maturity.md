# M61.0 — Testing and CI Maturity

## 1. Test Suite Inventory
- **Client (`client/src/`):** **14** test files (`*.test.js` / `*.test.jsx`).
- **Server (`server/src/`):** **104** test files (100 in `server` project + 4 in `server-minio` project: `minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`, `storageLifecycleMinioE2E.test.js`, `minioTestHelper.test.js`).
- **Total:** **118** test files configured across 3 projects in `vitest.config.mjs`.

## 2. CI Workflows (`.github/workflows/`)
- **`ci.yml`:** Runs `npm run lint`, `npm run format:check`, `npm run build:client`, `npm run test:client`, and `npm run test:server` on Node 20 & 22.
- **`dependency-audit.yml`:** Runs `npm audit --audit-level=high` weekly on Mondays.

## 3. Missing CI Gates & Coverage Gaps
1. **MinIO / S3 Conformance Excluded from CI:** `npm run test:minio` (`server-minio` project) is not run in `ci.yml`.
2. **Incomplete `npm audit` Scope:** `dependency-audit.yml` only audits root `package.json`, skipping `client/`, `server/`, and `backup/`.
3. **No Coverage Threshold Gate:** Neither `vitest.config.mjs` nor `ci.yml` enforces coverage thresholds.
4. **Missing Frontend Render Tests:** `Home.jsx` and `Register.jsx` lack dedicated unit/render test files.
