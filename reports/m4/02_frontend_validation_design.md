# 02 — Frontend Validation Design (M4)

`validateQuestionAnswer(question, value)` is a pure exported helper in `client/src/pages/PublicForm.jsx`:
- Empty optional fields return `null`.
- Numeric `min`/`max` apply only to `number` (handling `0` correctly).
- Text `minLength`/`maxLength`/`pattern` apply to text/email inputs, with `new RegExp(rules.pattern)` wrapped in `try/catch`.
