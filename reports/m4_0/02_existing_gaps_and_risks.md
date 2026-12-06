# 02 — Existing Gaps and Risks (M4.0)

1. **Client-Side Validation Gap (`PublicForm.jsx`):** `getForm` exposes `q.validation`, but `PublicForm.jsx` does not enforce `min`, `max`, `minLength`, `maxLength`, `pattern`, or display per-field `aria-invalid` / `aria-describedby` errors.
2. **Test Runner Split:** `npm test` mixes unit, `MongoMemoryReplSet`, and MinIO E2E tests into one 4.5-min run.
3. **Dashboard Search/Filtering:** `Dashboard.jsx` lacks search/status filtering for users with many forms.
