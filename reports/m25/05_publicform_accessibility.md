# M25 PublicForm Accessibility

- **`PublicForm.jsx`:**
  - Added `role="alert"` to the top-level error banner `<div>`.
  - Added `<span className="sr-only"> (required)</span>` inside non-grouped `<label>` when `question.required` is true (matching grouped `<legend>`).
  - Removed `role="alert"` from per-field `<p id="question-error-...">` while keeping `id`, `aria-invalid`, and `aria-describedby` intact to avoid N+1 duplicate screen-reader alerts.
