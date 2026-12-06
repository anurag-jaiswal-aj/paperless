# M6 — Remaining Risks

- **ReDoS on user-configured regexes:** `question.validation.pattern` is authored by form owners and executed via `new RegExp(v.pattern)`. Malformed regex syntax is caught, but catastrophic backtracking on complex owner-authored patterns is not bounded.
- **Unmodified backend test suites:** Only `formController.test.js` and `responseController.test.js` were run on the backend; other backend test files were not modified or run in this milestone.
