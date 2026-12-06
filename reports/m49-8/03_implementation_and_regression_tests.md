# M49.8 — Implementation & Regression Tests

| Check | Exact Command | Exit Code | Result |
|---|---|---|---|
| Backup / Restore / Replicate / Prune / Reconcile | `cd server && npx vitest run src/services/replicateTooling.test.js src/services/backupTooling.test.js src/services/restoreTooling.test.js src/services/pruneTooling.test.js src/services/storageReconciliationService.m17.test.js` | `0` | 5 files, 81 passed (81) (20/20 in `replicateTooling.test.js`) |
| Format Check | `npm run format:check` | `0` | All matched files use Prettier code style |
| Lint | `npm run lint` | `0` | 0 errors (4 pre-existing warnings in `FormBuilder.jsx`) |

*(All tests in `replicateTooling.test.js` use mocked S3 clients and isolated temp directories; no live MinIO or AWS S3 requests were made.)*
