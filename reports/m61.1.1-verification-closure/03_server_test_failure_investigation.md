# M61.1.1 — Server Test Failure Investigation (`replicateTooling.test.js`)

## 1. Root Cause
- `server/src/services/replicateTooling.test.js` (lines 722–761) resolves `../backup/package.json`, `../backup/node_modules/@aws-sdk/client-s3/package.json`, `../docker-compose.yml`, and `../docker-compose.staging.yml` relative to `process.cwd()`.
- Root `package.json` runs `"test:server": "vitest run --project server"` from `<repo-root>`, so `../backup/...` resolves to `/Users/anurag/Developer/backup/package.json` (`ENOENT`).

## 2. Verification
- **From repo root (`npm run test:server`):** `18 passed | 2 failed` in `replicateTooling.test.js` (`99/100` files, `2174/2176` tests passed).
- **From `server/` (`cd server && npx vitest run src/services/replicateTooling.test.js`):** **20/20 passed** (exit `0`).
- **M61.1 Attribution:** `replicateTooling.test.js` and `backup/package.json` were untouched by M61.1.

## 3. Disposition
- **Accepted Non-Blocking Finding:** Pre-existing CWD-relative path assumption in `replicateTooling.test.js`, unrelated to M61.1.
