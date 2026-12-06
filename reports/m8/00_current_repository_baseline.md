# M8 — Current Repository Baseline

- **Client Vitest:** `14/14` test files, `145/145` tests passing (`4.14s`–`11.78s`, jsdom).
- **Backend Controller Vitest:** `2/2` test files (`formController.test.js`, `responseController.test.js`), `220/220` tests passing (MongoMemoryServer).
- **Production Build:** `vite build` succeeds.
- **ESLint:** `0` errors (`4` pre-existing `react-hooks/exhaustive-deps` warnings in `FormBuilder.jsx`).
- **Completed Capabilities (M1–M7.1):** Core form/response wiring, OCC form builder, inline file preview, client+server question validation with safe-regex subset, dashboard search/status filtering, and UTC date-range filtering across list/analytics/export.
