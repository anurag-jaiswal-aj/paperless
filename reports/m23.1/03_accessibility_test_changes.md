# M23.1 Accessibility Test Changes

## `client/src/pages/PublicForm.test.jsx`

Added `M23.1: supports keyboard selection on single_choice radios and rating buttons with aria-pressed and numeric payload`:
- Focuses `Beta` radio in `single_choice`, triggers `Space` keyDown + click, and asserts `betaRadio.checked === true` and `Alpha` unchecked.
- Focuses rating button `'3'`, triggers `Enter` keyDown + click, and asserts `aria-pressed="true"` on `'3'` and `aria-pressed="false"` on `'4'`.
- Submits form and asserts `api.post` receives `{ answers: [{ questionId: 'q-sc', value: 'Beta' }, { questionId: 'q-rat', value: 3 }] }`.

**Result:** `PublicForm.test.jsx` passed **15/15** tests (exit code `0`).
