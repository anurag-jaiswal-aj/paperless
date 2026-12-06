# M64 Remote CI Failure Remediation & Release Verification

## Original Failed Runs (Commit `1487d52e898633e68371ce07f5abd45e6ea6f494`)
- **CI**: Run `47629037726` (`Lint & Client Build` passed; `Test (Node 20)` & `Test (Node 22)` failed).
- **Dependency Audit**: Run `47629035415` (`backup` passed; `root`, `client`, `server` failed).

## Root Causes & Remediations
1. **`replicateTooling.test.js:729` (`ENOENT: backup/node_modules/@aws-sdk/client-s3/package.json`)**:
   - **Root Cause**: `.github/workflows/ci.yml` `test` job installed `root`, `client`, and `server` dependencies, omitting `backup`.
   - **Fix**: Added `npm ci --prefix backup` to `.github/workflows/ci.yml` `test` job's `Install dependencies` step.
2. **`quiescenceInstanceFencing.test.js:89` (`AssertionError: expected true to be false`)**:
   - **Root Cause**: Fresh Linux CI Vitest workers can reach line 86 in `< 1000ms`, making `performance.now() - 1000 <= 0`, which `isInstanceLeaseValid()` treats as unset.
   - **Fix**: Updated `server/src/controllers/quiescenceInstanceFencing.test.js:86` to `Math.max(1, performance.now() - 1000)`.
3. **Dependency Audits**:
   - **Root**: Resolved all 4 high/critical vulnerabilities (`cross-spawn`, `undici`, `vite`, `zod`) via `npm audit fix` + lockfile regeneration (`0` high/critical remaining).
   - **Backup**: `0` vulnerabilities.
   - **Client & Server (Documented Audit Exceptions)**:
     - `client`: `react-router` (`GHSA-x8j4-g9rr-8j87`, high, requires `react-router-dom@7.18.7` major bump) and `vite` (`GHSA-587h-7wmj-h5pm`, high, dev-only, requires `vite@8.4.1` major bump).
     - `server`: `zod` (`GHSA-mrhx-c7xc-m3w5`, high, requires `zod@4.6.7` major bump) and `openai` (via `zod`).
     - Deferred to avoid unvalidated major-semver breaking upgrades in this hotfix release.

## Local Verification (Post-Remediation)
- `quiescenceInstanceFencing.test.js` (7/7) + `replicateTooling.test.js` (20/20): **27/27 passed** (exit `0`).
- `npm run test:client`: **17/17 files, 182/182 tests passed** (exit `0`).
- `npm run build:client`: **passed** (exit `0`).
- `npm run lint`: **0 errors, 1 warning** (exit `0`).
- `npm run format:check`: **passed** (exit `0`).
- `npm audit --audit-level=high` (root): **0 high/critical** (exit `0`).
- `npm audit --prefix backup --audit-level=high`: **0 vulnerabilities** (exit `0`).

## Final M64 Validation (Post-Lockfile Regeneration)
- **Fencing Determinism (`quiescenceInstanceFencing.test.js` x3)**: **7/7 passed** on all 3 consecutive runs (exit `0`).
- **Full Server Suite (`npm run test:server`)**: **104/106 passed (2203/2205)** on parallel run; the 2 failures (`quiescenceClosureK1402.test.js` F4-02 and `quiescenceService.test.js`) were transient `mongodb-memory-server` ephemeral port collisions (`Port already in use`) and both passed **53/53** (25/25 + 28/28, exit `0`) on immediate re-run.
- **Client Suite & Build**: **17/17 files, 182/182 tests passed**; `vite build` passed (1.99s, exit `0`).
- **Lint, Format, Diff**: `npm run lint` (`0` errors, `1` warning), `npm run format:check` (passed), `git diff --check` (passed).
- **Dependency Audit Workflow Compatibility**:
  - `root` (`npm audit --audit-level=high`): **0 high/critical** (5 moderate in `eslint`/`glob`, exit `0`).
  - `backup` (`npm audit --prefix backup --audit-level=high`): **0 vulnerabilities** (exit `0`).
  - `client` (`npm audit --prefix client --audit-level=high`): **2 high** (`react-router` via `react-router-dom@7.18.7` major bump) + 2 moderate (`esbuild` via `vite@8.4.1` major bump) -> **will fail `dependency-audit.yml` until major-semver upgrades are scheduled**.
  - `server` (`npm audit --prefix server --audit-level=high`): **2 high** (`zod@4.6.7` major bump + `openai` via `zod`) + 2 moderate (`minimatch` via `nodemon`) -> **will fail `dependency-audit.yml` until major-semver upgrades are scheduled**.
