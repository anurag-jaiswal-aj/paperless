# 01 — Acceptance Criteria Coverage (M5.1)

All M5.1 scenarios are now covered in `client/src/pages/Dashboard.test.jsx` (`4/4` tests):
- Loading/error/empty-collection states
- Exact, partial, case-insensitive, whitespace-trimmed, and cleared search
- `all`, `draft`, `published`, `closed` status filters + combined search/status + `Clear filters`
- `Edit`, `Results`, `Share`, and `ConfirmDialog` cancel + delete while filtered
