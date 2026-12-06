# M21 Security, Testing & DX Audit

## 1. CI Coverage (`.github/workflows/ci.yml`)

- **`lint-and-build` job** (Node `22`, `timeout-minutes: 10`):
  - `npm ci` + `npm ci --prefix client`
  - `npm run lint` (`eslint client/src server/src`)
  - `npm run build:client` (`cd client && npm run build`)
- **`test` job** (Matrix Node `['20', '22']`, `fail-fast: false`, `timeout-minutes: 15`):
  - `npm ci` + `npm ci --prefix client` + `npm ci --prefix server`
  - `npm run test:client` (`vitest run -c client/vitest.config.js client/src/`)
  - Explicit 9-suite `npx vitest run --project server ...` command covering:
    - 4-suite core: `storageReconciliationService.m17.test.js`, `reconciliationScheduler.test.js`, `responseController.test.js`, `formController.test.js`
    - 3 upload suites: `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`, `durableS3OrphanRecovery.test.js`
    - Security & schema: `securityAuditIntegration.test.js`, `schemaIndexes.test.js`

## 2. Action Pinning & Workflow Security

- **Action pinning**: `actions/checkout@v4` (with `persist-credentials: false`) and `actions/setup-node@v4` are pinned to major `@v4` tags, not immutable commit SHAs.
- **Permissions & concurrency**: Top-level `permissions: contents: read` and `concurrency` with `cancel-in-progress: true` are properly configured.

## 3. Vitest, `package.json`, & `docs/TESTING.md`

- `vitest.config.mjs` defines a `server` project (`server/**/*.test.js`, excluding `minioIntegration.test.js` and `S3StorageProviderMinioConformance.test.js`, `environment: 'node'`, `globals: true`, `hookTimeout: 30000`, `testTimeout: 30000`) plus `./client/vitest.config.js`.
- `package.json` exposes `test`, `test:watch`, `test:client`, `test:server`, `test:reconciliation`, `lint`, `format`, `format:check`, and `build:client`.
- `docs/TESTING.md` accurately documents Node 20/22 LTS, `npm ci` lockfile-pinned installs, common commands, and the MinIO-excluded suites.

## 4. Remaining Security & DX Gaps

1. **Partial server test coverage in CI**: `ci.yml` runs only 9 explicit server test files rather than `npm run test:server` (which discovers ~90+ `server/**/*.test.js` files, including `authController.test.js`, `csrfProtection.test.js`, `quiescence*.test.js`, `causalFence/*.test.js`, `uploadToctouAndProvenance.test.js`, `uploadAdmissionService.test.js`, etc.).
2. **No `format:check` or `npm audit` in CI**: `package.json` defines `format:check`, but CI does not run it, nor does CI run dependency vulnerability auditing (`npm audit`).
3. **Action tag pinning**: `@v4` tags are mutable; pinning `actions/checkout` and `actions/setup-node` to full commit SHAs would harden supply-chain security.
4. **MinIO E2E file**: `server/src/controllers/storageLifecycleMinioE2E.test.js` exists in `server/` alongside the two excluded MinIO suites, but is not listed in `vitest.config.mjs` `exclude` or `docs/TESTING.md`.
