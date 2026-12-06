# 06 — GitHub Actions CI Design

Created `.github/workflows/ci.yml`:
- Triggers on `push` and `pull_request` to `main`.
- `permissions: contents: read`, `persist-credentials: false`, concurrency cancellation, explicit job timeouts (`10` / `15` min).
- `lint-and-build` job: `npm ci`, `npm ci --prefix client`, `npm run lint`, `npm run build:client`.
- `test` job (Node `20` & `22` matrix): `npm ci`, `npm ci --prefix client`, `npm ci --prefix server`, `npm run test:client`, and `npx vitest run --project server server/src/services/storageReconciliationService.m17.test.js server/src/services/reconciliationScheduler.test.js server/src/controllers/responseController.test.js server/src/controllers/formController.test.js`.
