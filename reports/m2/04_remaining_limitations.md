# 04 — Remaining Limitations (M2)

1. `FormBuilder.jsx` still contains native `alert()` / `confirm()` calls (left untouched to avoid disrupting its 1,471-line OCC/autosave state machine in this pass).
2. `Responses.jsx` and `Dashboard.jsx` were verified via `vite build`, `npm run lint`, and `M2AccessibilityAndUX.test.jsx` (`3/3` passed); full `client` Vitest suite (`11` existing files) was verified in M1.1.
