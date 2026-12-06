# 07 — Next Three Milestone Candidates (M6.0)

1. **Candidate 1 — End-to-End Question Validation Rules (`FormBuilder.jsx` UI + `submitResponse` Backend Enforcement):** Closes the two-sided gap where `PublicForm.jsx` enforces `min`, `max`, `minLength`, `maxLength`, `pattern`, but `FormBuilder.jsx` cannot configure them and `submitResponse` does not enforce them.
2. **Candidate 2 — Response Date-Range Filtering (`Responses.jsx`):** Adds `startDate`/`endDate` UI controls wired to existing backend query params.
3. **Candidate 3 — Test & DX Split (`test:unit` vs `test:integration`):** Separates fast unit tests from 4.5-min MongoDB/MinIO integration runs.
