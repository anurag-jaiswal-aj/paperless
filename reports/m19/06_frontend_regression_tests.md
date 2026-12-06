# 06 — Frontend Regression Tests

- `PublicForm.test.jsx`: Added `M19: binds id, aria-invalid, aria-describedby on dropdown/date/file and routes file size errors to fieldErrors`.
- `Dashboard.test.jsx`: Added `M19: blocks share-link copy for draft and closed forms with toast feedback`.
- `npx vitest run -c client/vitest.config.js client/src/` — **14 test files passed, 162/162 tests passed** (exit code 0).
- `npm run lint` — **0 errors**, 4 pre-existing warnings in `FormBuilder.jsx` (exit code 0).
- `npm run build:client` — **passed in 2.09s** (exit code 0).
