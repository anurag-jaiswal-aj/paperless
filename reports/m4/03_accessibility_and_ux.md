# 03 — Accessibility and UX (M4)

- Invalid inputs receive `aria-invalid="true"` and `aria-describedby="question-error-<id>"`.
- Error messages render with `id="question-error-<id>"` and `role="alert"`.
- Invalid submit focuses the first invalid input (`document.getElementById(\`question-\${firstInvalidId}\`)?.focus()`).
- Correcting a field re-validates and clears its error immediately.
