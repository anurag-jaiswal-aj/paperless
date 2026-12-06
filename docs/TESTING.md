# Paperless Testing Guide

## Prerequisites
- **Node.js**: 20 LTS or 22 LTS (tested on 24.10.0)
- **npm**: Lockfile-pinned (`npm ci`, `npm ci --prefix client`, `npm ci --prefix server`)

## Common Commands
- **Frontend tests (`jsdom`)**: `npm run test:client`
- **Backend tests (`node`)**: `npm run test:server`
- **Live MinIO tests (`node`)**: `npm run test:minio`
- **Storage reconciliation tests**: `npm run test:reconciliation`
- **Full safe suite**: `npm test`
- **Lint**: `npm run lint`
- **Format check**: `npm run format:check`
- **Client production build**: `npm run build:client`

## CI & Supply-Chain Hardening
- **CI (`.github/workflows/ci.yml`)**: Runs `npm run lint`, `npm run format:check`, and `npm run build:client` in `lint-and-build`, plus `npm run test:client` and `npm run test:server` across Node 20 and 22 with `permissions: contents: read` and `persist-credentials: false`.
- **Dependency Audit (`.github/workflows/dependency-audit.yml`)**: Runs weekly (`cron: '0 6 * * 1'`) and on `workflow_dispatch` with `permissions: contents: read` and `persist-credentials: false`, executing `npm audit --audit-level=high` (`continue-on-error: false`, no auto-PRs or auto-merges).
- **Action Pinning**: `actions/checkout` (`11d5960a326750d5838078e36cf38b85af677262 # v4`) and `actions/setup-node` (`49933ea5288caeca8642d1e84afbd3f7d6820020 # v4`) are pinned to immutable commit SHAs verified against upstream `refs/tags/v4`.

## External Infrastructure Suites
Suites requiring a live MinIO/S3 instance (`minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`, `storageLifecycleMinioE2E.test.js`, `minioTestHelper.test.js`) are excluded from the default `server` project and CI, and can be run locally via `npm run test:minio` when MinIO is available.
