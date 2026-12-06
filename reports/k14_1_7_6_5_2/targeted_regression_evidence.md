# Targeted Regression Evidence

- **21-File Parallel Run:** `npx vitest run ...` -> `434 passed | 1 failed (435 tests)` in `84.85s` (single timing flake in `quiescenceDisconnectDrain.test.js:190`).
- **Isolated Re-run:** `npx vitest run server/src/controllers/quiescenceDisconnectDrain.test.js` -> `11 passed (11)` in `9.08s` (Exit Code `0`).
- **Admission Suite:** `uploadAdmissionService.test.js` -> `20/20 passed`.
