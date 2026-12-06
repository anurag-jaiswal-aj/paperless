# M61.1.1 — M61.1 Regression Verification

- **Theme Persistence & Legacy Compatibility:** Verified in `server/src/models/form.js` (`theme` subdocument with `''` defaults, no new indexes) and `server/src/controllers/formController.js` (`validateAndMergeTheme`, `sanitizePublicTheme`).
- **Theme Security & Public Rendering:** Verified in `client/src/utils/formTheme.js` and `client/src/pages/PublicForm.jsx` (strict `#RRGGBB`, `https://` URLs, contrast-safe `--form-on-accent`, legacy fallback).
- **Frontend Reliability Fixes:** Verified across `authSlice.js`, `Navbar.jsx`, `Loader.jsx`, `Dashboard.jsx`, `Responses.jsx`, and `PublicForm.jsx`.
- **Targeted Tests:** `server/src/controllers/formTheme.test.js` (**5/5 passed**), `client/src/utils/formTheme.test.jsx` (**4/4 passed**).
