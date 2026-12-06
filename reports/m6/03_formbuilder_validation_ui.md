# M6 — FormBuilder Validation UI

In `client/src/pages/FormBuilder.jsx`:
- Added a `Validation Rules` section for `number`, `short_text`, `long_text`, and `email` questions.
- `number`: `Min` (`aria-label="Min value"`) and `Max` (`aria-label="Max value"`).
- `short_text`, `long_text`, `email`: `Min Length` (`aria-label="Min length"`) and `Max Length` (`aria-label="Max length"`).
- `short_text`, `long_text`: `Pattern (Regex)` (`aria-label="Pattern regex"`).
- Updates use `handleDebouncedQuestionUpdate(question._id, { validation: nextValidation })` and `flushQuestionUpdate(question._id)` on blur.
