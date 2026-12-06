# M63 — CI/CD and Build Reliability

- **`.github/workflows/ci.yml`:** Runs `lint-and-build` (Node 22: `lint`, `format:check`, `build:client`) and `test` (Node 20 & 22: `test:client`, `test:server`).
- **`.github/workflows/dependency-audit.yml`:** Audits all 4 roots (`root`, `client`, `server`, `backup`) with `npm audit --audit-level=high`.
- **Open CI Gaps:** `npm run lint` (13 problems: 9 errors including `server.js:142` `_indexManagementMode`, 4 warnings), `npm run format:check` (17 files), and `replicateTooling.test.js` CWD-dependency (passes 20/20 from `server/`).
