# M6 — Backend Validation Enforcement

In `server/src/controllers/responseController.js` (`submitResponse`):
- `short_text` / `long_text`: enforces `validation.minLength`, `validation.maxLength`, and `validation.pattern` (wrapped in `try/catch` so malformed regexes do not crash submission).
- `email`: enforces `validation.minLength` and `validation.maxLength`.
- `number`: enforces `validation.min` and `validation.max` on `Number(val)`.
- Error messages match `PublicForm.jsx` (`validateQuestionAnswer`) and return HTTP `400`.
