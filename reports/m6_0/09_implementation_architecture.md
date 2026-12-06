# 09 — Implementation Architecture (M6.0)

- **Backend (`server/src/controllers/responseController.js`):** Enforce `question.validation` (`min`, `max`, `minLength`, `maxLength`, `pattern` with `try/catch` / safe regex) in `submitResponse`.
- **Frontend (`client/src/pages/FormBuilder.jsx`):** Add validation rule inputs (`min`/`max` for `number`, `minLength`/`maxLength`/`pattern` for `short_text`/`long_text`, `minLength`/`maxLength` for `email`) using existing OCC question update flow.
- **Out of Scope:** Custom error-message templates, cross-question validation, or breaking schema migrations.
