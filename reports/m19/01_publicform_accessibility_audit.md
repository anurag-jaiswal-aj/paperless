# 01 — PublicForm Accessibility Audit

- `PublicForm.jsx:367-382` (`dropdown`), `405-414` (`date`), and `416-434` (`file`/`file_upload`) now bind `id={`question-${questionId}`}`, `aria-invalid={ariaInvalid}`, and `aria-describedby={ariaDescribedBy}` matching `short_text`, `long_text`, `number`, and `email`.
- `<label htmlFor={`question-${questionId}`}>` (`line 526`) and `document.getElementById(\`question-${firstInvalidId}\`)?.focus()` (`line 184`) now work for all single-control inputs.
