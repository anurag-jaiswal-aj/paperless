# M23 Accessibility & Validation Tests

## `client/src/pages/PublicForm.test.jsx`

Added two M23 tests:
1. `M23: renders semantic fieldset/legend groups with aria-invalid, aria-describedby, and error clearing for single_choice, multiple_choice, and rating`:
   - Verifies `<fieldset>` + `<legend>` accessible group names (`getByRole('group', { name: ... })`).
   - Verifies `aria-invalid="true"` and `aria-describedby="question-error-..."` on invalid submit.
   - Verifies first-invalid focus lands on the first radio option.
   - Verifies error clearing (`aria-invalid="false"`) upon selection and unchanged submission payload (`[{ questionId, value }]`).
2. `M23: focuses first invalid control in question order across grouped and non-grouped questions`:
   - Verifies focus lands on the first enabled checkbox when `multiple_choice` is first invalid, and moves to `short_text` once `multiple_choice` is answered.

**Result:** `npx vitest run client/src/pages/PublicForm.test.jsx` -> **14/14 passed** (exit code `0`).
