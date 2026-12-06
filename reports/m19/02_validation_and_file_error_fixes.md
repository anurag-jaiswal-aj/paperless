# 02 — Validation and File Error Fixes

- `PublicForm.jsx:422-430`: Removed `setError(...)` / `setError('')` from `file` `onChange`. Oversized files (> 5MB) now set `fieldErrors[questionId]` directly, and valid/cleared selections delete `fieldErrors[questionId]` without clobbering global `error` or other fields' errors.
