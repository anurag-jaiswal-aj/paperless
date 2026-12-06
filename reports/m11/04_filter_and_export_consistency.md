# 04. Filter and Export Consistency

## 1. Endpoint & UI Parity
- `Responses.jsx` uses `buildFilterQuery(range, search)` for:
  - `fetchData` (`GET /api/responses/:id?page=1&limit=10&...` and `GET /api/responses/:id/analytics?...`)
  - `fetchResponses` (pagination preserves `appliedRange` and `appliedSearch`)
  - `handleExport` (`GET /api/responses/:id/export?format=csv|json&...`)
  - Error card `Retry` button (`fetchData(appliedRange, appliedSearch)`)
- AI endpoints (`summary`, `themes`, `categorize`) remain untouched and continue using `buildDateQuery(appliedRange)` per M11 scope.
