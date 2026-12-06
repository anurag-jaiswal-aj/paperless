# 05 — Test Script and Coverage Design

- `npm run test:client`: `vitest run -c client/vitest.config.js client/src/` (14 files, 162 tests).
- `npm run test:reconciliation`: `vitest run --project server server/src/services/storageReconciliationService.m17.test.js server/src/services/reconciliationScheduler.test.js` (2 files, 18 tests).
- `npm run test:server`: `vitest run --project server` (89 server files).
- `npm test`: `vitest run` (both `server` and `client` projects).
