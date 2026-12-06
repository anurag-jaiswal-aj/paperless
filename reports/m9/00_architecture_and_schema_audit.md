# M9 — Architecture and Schema Audit

- Inspected `Form.js`, `Question.js`, `formRoutes.js`, `formController.js`, and `Dashboard.jsx`.
- `formController.js` uses `withRequiredTransaction` for atomic multi-document writes.
- `Question.js` references other questions via `visibilityRule.targetQuestionId`.
