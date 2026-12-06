# 03 — CI Workflow Audit

- `.github/workflows/ci.yml` triggers on `push` and `pull_request` to `main`.
- `lint-and-build`: `npm ci`, `npm ci --prefix client`, `npm run lint`, `npm run build:client` (`timeout-minutes: 10`).
- `test` (Node `20` & `22` matrix): `npm ci`, `npm ci --prefix client`, `npm ci --prefix server`, `npm run test:client`, and the 4-suite backend/reconciliation regression (`timeout-minutes: 15`).
