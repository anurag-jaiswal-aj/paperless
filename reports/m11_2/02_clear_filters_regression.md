# 02. Clear Filters Regression

Added `M11.2: empty-state Clear filters button clears both search and date filters and refetches unfiltered` in `client/src/pages/Responses.test.jsx`:
- Applies `search=nonexistent` and `startDate=2026-11-01` returning 0 responses.
- Verifies `"No matching responses"` and clicks `"Clear filters"`.
- Confirms `api.get` refetches `/api/responses/...?page=1&limit=10` and `/api/responses/.../analytics` with no query params, and both inputs reset to `''`.
