# M6.1 — M6 Implementation Audit

- **Scope:** End-to-End Question Validation Rules (`FormBuilder.jsx`, `PublicForm.jsx`, `formController.js`, `responseController.js`).
- **Findings:**
  1. `PublicForm.jsx` (`validateQuestionAnswer`): coerced booleans and single-element arrays into numbers for `number` questions. Fixed by requiring `typeof value === 'number' || typeof value === 'string'` and guarding `Number.isFinite` on `rules.min` / `rules.max`.
  2. `formController.js` (`addQuestion`, `updateQuestion`): accepted arbitrary `req.body.validation` without validation. Fixed by validating `validation` type, finite `min`/`max` (`min <= max`), non-negative integer `minLength`/`maxLength` (`minLength <= maxLength`), `pattern` length `<= 256`, valid `RegExp`, and nested-quantifier ReDoS guard.
  3. `responseController.js` (`submitResponse`): silently ignored malformed stored `pattern` and had no ReDoS/length guard. Fixed to fail closed with HTTP `400` on malformed or unsafe stored `pattern`.
  4. `FormBuilder.jsx`: switching question types left incompatible `validation` keys. Fixed by clearing `validation: {}` when switching between incompatible types.
