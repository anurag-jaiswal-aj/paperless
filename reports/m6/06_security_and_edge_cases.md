# M6 — Security and Edge Cases

- Server-side `submitResponse` never trusts client-supplied validation rules; it reads `question.validation` directly from the database `Question` documents.
- Malformed regex patterns in `question.validation.pattern` are caught with `try/catch` in `submitResponse` so they cannot throw unhandled exceptions or cause 500 errors.
- Empty numeric/string inputs in `FormBuilder.jsx` clear the corresponding `validation` key (`undefined`) rather than storing `NaN` or empty strings.
