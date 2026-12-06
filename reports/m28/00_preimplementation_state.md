# M28 Pre-Implementation State

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (verified before any edits).
- Git working-tree state recorded via `git status --porcelain` (preserved from M27.1).
- M27.1 baseline: `backupTooling.test.js` (12/12), `restoreTooling.test.js` (11/11), `configHardening.test.js` (3/3), `test:reconciliation` (18/18), `lint` (0 errors).

## Agent File Ownership Plan
- **Agent A (Email Lifecycle):** `server/src/services/emailLifecycleService.js` (new), `server/src/controllers/responseController.js` (email dispatch scope), `server/src/services/emailLifecycleService.test.js` (new) — Lead integrates shutdown hook in `server/src/server.js`.
- **Agent B (Rate-Limit Standardization):** `server/src/middleware/rateLimitPolicy.js` (new), `server/src/routes/responseRoutes.js`, `server/src/routes/aiRoutes.js`, `server/src/routes/authRoutes.js`, `server/src/routes/formRoutes.js`, `server/src/middleware/rateLimitPolicy.test.js` (new).
- **Agent C (CI & Supply-Chain Hardening):** `.github/workflows/ci.yml`, `.github/workflows/dependency-audit.yml` (new scheduled read-only audit), `docs/TESTING.md`.
- **Agent D:** Read-only independent reviewer.
