# 04 — Remaining Limitations (M1.1)

1. `PublicForm.jsx` enforces `required` and 5MB file size, but does not yet enforce additional `q.validation` rules (e.g., `min`, `max`, `minLength`, `maxLength`, `pattern`) client-side; backend `submitResponse` remains authoritative.
2. Full backend `vitest` suite includes environment-dependent MongoDB/MinIO integration tests.
3. Git checkpoint (commit/push) remains deferred per M1.1 rules.
