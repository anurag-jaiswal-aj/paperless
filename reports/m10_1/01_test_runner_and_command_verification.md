# 01. Test Runner and Command Verification

## 1. Context & Discrepancy Resolution
The M10 report referenced Jest as the backend test runner with simulated Jest report outputs.
An independent audit in M10.1 examined:
- Root `package.json`
- `client/package.json`
- `server/package.json`
- Configuration files (`vitest.config.js`, `client/vitest.config.js`, `server/vitest.config.js`)

**Conclusive Determination:**
- There is **no Jest installed, configured, or present** in Paperless.
- The repository exclusively uses **Vitest v5.0.3** across both root, frontend, and backend tests (`"test": "vitest run"` in root `package.json`).
- The reference to Jest in M10 documentation was a documentation styling defect. The underlying test assertions, implementation code, and test execution were all performed by Vitest.

## 2. Configuration Analysis
- **Root `vitest.config.js`:**
  Configured with:
  ```javascript
  environmentMatchGlobs: [
    ['**/*.test.jsx', 'jsdom'],
    ['**/*.test.js', 'node']
  ]
  ```
  **Root Cause of Root Runner Failure on Client Tests:**
  `environmentMatchGlobs` was deprecated in Vitest 3 and removed in Vitest 4+ in favor of workspace `projects`. In Vitest v5.0.3, `environmentMatchGlobs` is completely ignored and unparsed, causing Vitest to fall back to its default environment (`node`).
  - 11 of the 14 client test files still pass under the root runner only because they declare an explicit file-level docblock: `/** @vitest-environment jsdom */`.
  - The remaining 3 client test files without that docblock (`client/src/pages/Dashboard.test.jsx`, `client/src/components/FilePreviewModal.test.jsx`, `client/src/components/M2AccessibilityAndUX.test.jsx`) run in `node`, failing 10 DOM assertions with `ReferenceError: document is not defined`.
- **Client `client/vitest.config.js`:**
  Configured with `environment: 'jsdom'` and `@vitejs/plugin-react`.
  Running with `-c client/vitest.config.js` correctly applies `jsdom` across all 14 frontend test files.

## 3. Discrepancy Analysis on Earlier Test Counts
- **The "224" Count Provenance:**
  In Milestone 9/9.1 (`reports/m9_1/08_final_verdict.md`), the 224 backend controller test count was established by running:
  `npx vitest run server/src/controllers/formController.test.js server/src/controllers/responseController.test.js` (80 in `formController.test.js` + 144 in `responseController.test.js` = 224 tests).
  In Milestone 10, this number was mistakenly carried over into M10 reports alongside Jest formatting syntax, when the actual M10 backend scope was `aiController.test.js` (44) + `responseController.test.js` (144) = 188 tests.
- **Frontend Suites & Counts:**
  `client/src/` contains exactly 14 test files totaling 148 tests (147 prior to M10.1; 148 after M10.1's race-invalidation regression test). Earlier M10 report tables mistakenly invented non-existent files (`AuthContext.test.jsx`, `NotFound.test.jsx`) and distorted per-file counts while keeping the overall total (147) accurate. All tests are now fully cataloged and reproducible.

## 3. Verified Reproducible Test Commands

### 3.1 Backend AI & Response Controllers
Command:
```bash
npx vitest run server/src/controllers/aiController.test.js server/src/controllers/responseController.test.js
```
- **Runner:** Vitest v5.0.3 (node environment)
- **Exit Code:** 0
- **Suites:** 2 passed, 2 total
- **Tests:** 188 passed, 188 total (44 in `aiController.test.js`, 144 in `responseController.test.js`)
- **Duration:** 45.08s

### 3.2 Backend Form Controller & Regex Safety
Command:
```bash
npx vitest run server/src/controllers/formController.test.js server/src/utils/regexSafety.test.js
```
- **Runner:** Vitest v5.0.3 (node environment)
- **Exit Code:** 0
- **Suites:** 2 passed, 2 total
- **Tests:** 84 passed, 84 total (80 in `formController.test.js`, 4 in `regexSafety.test.js`)
- **Duration:** 13.18s

### 3.3 Full Frontend Vitest Suite
Command:
```bash
npx vitest run -c client/vitest.config.js client/src/
```
- **Runner:** Vitest v5.0.3 (jsdom environment)
- **Exit Code:** 0
- **Suites:** 14 passed, 14 total
- **Tests:** 147 passed, 147 total
- **Duration:** 7.46s

### 3.4 Focused Frontend Responses Suite
Command:
```bash
npx vitest run -c client/vitest.config.js client/src/pages/Responses.test.jsx
```
- **Runner:** Vitest v5.0.3 (jsdom environment)
- **Exit Code:** 0
- **Suites:** 1 passed, 1 total
- **Tests:** 23 passed, 23 total
- **Duration:** 1.13s

### 3.5 Production Build
Command:
```bash
npm run build:client
```
- **Exit Code:** 0
- **Duration:** 2.71s
- **Output:** Built bundles in `client/dist/` with 0 errors.

### 3.6 ESLint
Command:
```bash
npm run lint
```
- **Exit Code:** 0
- **Result:** 0 errors (4 pre-existing `exhaustive-deps` warnings in `FormBuilder.jsx`).
