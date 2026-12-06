# M52.2 — Security & Regression Validation

| Check | Exact Command | Exit Code | Result |
|---|---|---|---|
| Combined Suite | `cd server && npx vitest run src/migrations/schemaCompatibilityGate.test.js src/migrations/migrationFramework.test.js src/server.test.js` | `0` | 3 files, 63 passed (63) (`server.test.js` 54/54, `schemaCompatibilityGate.test.js` 3/3, `migrationFramework.test.js` 6/6) |
| Format Check | `npm run format:check` | `0` | All matched files formatted |
| Lint | `npm run lint` | `0` | 0 errors (4 pre-existing warnings in `FormBuilder.jsx`) |
