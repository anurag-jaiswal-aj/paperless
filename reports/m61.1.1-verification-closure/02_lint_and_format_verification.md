# M61.1.1 — Lint and Format Verification

## 1. `npm run lint`
- **Exit Code:** `1`
- **Findings:** 5 problems (1 error, 4 warnings) — **0 M61.1-introduced errors**:
  - `server/src/server.js:140:32` — `'_indexManagementMode' is assigned a value but never used` (`no-unused-vars`, pre-existing).
  - `client/src/pages/FormBuilder.jsx:262,426,584,874` — `react-hooks/exhaustive-deps` warnings for `toast` (pre-existing).

## 2. `npm run format:check`
- **Exit Code:** `1`
- **Findings:** 3 pre-existing files — **0 M61.1-introduced formatting issues**:
  - `server/src/config/dockerNetworkConnectivity.test.js`
  - `server/src/server.test.js`
  - `server/src/services/backupTooling.test.js`
