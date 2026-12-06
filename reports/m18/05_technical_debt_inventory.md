# 05 — Technical Debt Inventory

| Issue | Evidence | Impact | Severity | Effort | Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `PublicForm.jsx` missing `id`/ARIA on `dropdown`/`date`/`file` | `PublicForm.jsx:367-434` | Broken labels, focus-on-error, SR errors | High | Small | **M19** |
| `PublicForm.jsx` `file` size error in global `error` | `PublicForm.jsx:422-430` | Misplaced error banner | High | Small | **M19** |
| `Dashboard.jsx` `copyShareLink` unguarded for `draft`/`closed` | `Dashboard.jsx:152-156` | Broken respondent links shared | Medium | Small | **M19** |
| `FormBuilder.jsx` `text-black` in dark mode | `FormBuilder.jsx:1522` | Unreadable input in dark mode | Low | Trivial | **M19** |
| `Responses.jsx` AI endpoints omit `appliedSearch` | `Responses.jsx:369-427` | Filter mismatch / user confusion | Medium | Small | M20 |
| Root `vitest.config.js` ESM + `environmentMatchGlobs` | `vitest.config.js:1-13` | Vitest v5 deprecation warning | Medium | Small | M20/M21 |
| Missing `.github/workflows` CI | `.github/workflows` absent | No automated PR/push gating | Medium | Small | M20/M21 |
| Untracked `setImmediate` email in `submitResponse` | `responseController.js:1164-1179` | Email dropped on fast shutdown | Low | Small | Deferred |
| Concurrent duplicate `Idempotency-Key` at `maxResponses` | `responseController.js:947-963` | Edge-case 403 instead of 200 | Low | Medium | Deferred |
