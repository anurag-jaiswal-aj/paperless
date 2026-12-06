# M23 Agent Findings

- **Agent A (Accessibility Semantics):** Recommended native `<fieldset>` + `<legend>` for `single_choice`, `multiple_choice`/`checkbox`, and `rating` (with `border-0 p-0 m-0 min-w-0` and `w-full p-0` to preserve layout), `aria-describedby={ariaDescribedBy}`, `aria-invalid={ariaInvalid}`, and `<span className="sr-only"> (required)</span>` when required.
- **Agent B (Validation & Focus):** Confirmed `document.getElementById(\`question-${firstInvalidId}\`)?.focus()` silently fails for grouped controls; recommended `questionRefs` + querying the first enabled, non-hidden interactive element inside a group container.
- **Agent C (Regression & Security):** Confirmed `PublicForm.test.jsx` passes 12/12; documented payload/API invariants (`[{ questionId, value }]`, `name={questionId}` on radios, `rating` numeric `1..5`, `Idempotency-Key`, M19 `dropdown`/`date`/`file` fixes) that must remain untouched.
