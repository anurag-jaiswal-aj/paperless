# 06. Frontend Regression Coverage

Added `M11.1` lifecycle test in `client/src/pages/Responses.test.jsx` covering:
- Pagination reset to `page=1` after applying search.
- Pagination (`Next`) retaining active search filter.
- JSON export using active search filter.
- Empty search results (`No matching responses` + `Clear filters`).
- API error + `Retry` retaining active search filter.
