# 01 — Backend Validation Contract (M4)

Agent A verified `server/src/controllers/responseController.js` (`submitResponse` lines 297–533):
- Backend enforces `required` (including whitespace-only on `short_text`/`long_text`), `email` regex, `number` (`Number.isFinite`), `rating` (`1..5`), `date` (`YYYY-MM-DD`), and `short_text`/`long_text` (`1000`/`20000` max).
- `getForm` (`formController.js:202`) exposes `question.validation` (`min`, `max`, `minLength`, `maxLength`, `pattern`), which `PublicForm.jsx` now enforces client-side before submission.
