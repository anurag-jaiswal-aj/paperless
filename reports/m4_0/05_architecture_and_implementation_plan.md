# 05 — Architecture and Implementation Plan (M4.0)

- **Frontend (`client/src/pages/PublicForm.jsx`):**
  - Add `fieldErrors` state keyed by `question._id`.
  - Validate `required`, `minLength`, `maxLength`, `min`, `max`, `pattern`, and 5MB file size before `api.post`.
  - Bind `id="question-<id>"`, `aria-invalid={Boolean(fieldErrors[id])}`, `aria-describedby="question-error-<id>"`, and render inline error `<p id="question-error-<id>" role="alert">`.
- **Backend:** No changes required (`submitResponse` remains authoritative).
