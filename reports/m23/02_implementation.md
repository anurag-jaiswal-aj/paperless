# M23 Implementation

## `client/src/pages/PublicForm.jsx`

1. **Semantic Grouping (`<fieldset>` + `<legend>`):**
   - For `single_choice`, `multiple_choice`, `checkbox`, and `rating` (`isGrouped`), replaced `<label htmlFor="question-...">` with:
     - `<fieldset id={`question-${question._id}`} aria-invalid={hasError ? 'true' : 'false'} aria-describedby={errorId} className="border-0 p-0 m-0 min-w-0">`
     - `<legend className="block w-full p-0 mb-5 font-semibold text-lg md:text-xl">` containing `{question.label}`, `<span className="text-red-600 dark:text-red-400 ml-1.5" aria-hidden="true">*</span>`, and `<span className="sr-only"> (required)</span>` when `question.required` is true.
   - Non-grouped controls (`short_text`, `long_text`, `number`, `email`, `dropdown`, `date`, `file`) retain `<label htmlFor="question-...">` and existing M19 attributes unchanged.

2. **First-Invalid Focus (`handleSubmit`):**
   - When `firstInvalidId` is set, looks up `document.getElementById(\`question-${firstInvalidId}\`)`.
   - If `target.tagName === 'FIELDSET'`, queries `'input:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])'` and focuses the first enabled, non-hidden interactive control.
   - Otherwise, focuses `target` directly.
