# 05 — Test Scripts and Organization

Updated `package.json` scripts:
- `"test": "vitest run"`
- `"test:watch": "vitest"`
- `"test:client": "vitest run -c client/vitest.config.js client/src/"`
- `"test:server": "vitest run --project server"`
- `"test:reconciliation": "vitest run --project server server/src/services/storageReconciliationService.m17.test.js server/src/services/reconciliationScheduler.test.js"`

Documented in `docs/TESTING.md`.
