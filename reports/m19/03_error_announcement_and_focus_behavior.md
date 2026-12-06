# 03 — Error Announcement and Focus Behavior

- Field-level errors render with `id={`question-error-${questionId}`}` and `role="alert"`, referenced by `aria-describedby` when `fieldErrors[questionId]` is present.
- `aria-invalid` is `'true'` only when `fieldErrors[questionId]` is truthy and omitted (`null`) when valid.
