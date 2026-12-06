# M49.7 — Automated Security & Regression Tests

| Check | Exact Command | Exit Code | Result |
|---|---|---|---|
| Replicate Tooling | `cd server && npx vitest run src/services/replicateTooling.test.js` | `0` | 1 file, 19 passed (19) |
| Backup / Restore / Prune / Reconcile | `cd server && npx vitest run src/services/backupTooling.test.js src/services/restoreTooling.test.js src/services/pruneTooling.test.js src/services/storageReconciliationService.m17.test.js` | `0` | 4 files, 61 passed (61) |
| Format Check | `npm run format:check` | `0` | All matched files use Prettier code style |
| Lint | `npm run lint` | `0` | 0 errors (4 pre-existing warnings in `FormBuilder.jsx`) |

*(Note: All tests in `replicateTooling.test.js` use mocked S3 clients / isolated temp directories; no live MinIO or MongoDB connections were made.)*
