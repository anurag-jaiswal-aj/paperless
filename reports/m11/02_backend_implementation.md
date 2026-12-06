# 02. Backend Implementation

## 1. Shared Utility (`server/src/utils/searchQuery.js`)
- `escapeRegex(str)`: Escapes `.*+?^${}()|[]\`.
- `parseSearchParam(search)`: Enforces string-only contract, trims whitespace, treats empty strings as `null`, and enforces `MAX_SEARCH_LENGTH = 200`.
- `buildSearchFilter(search)`: Returns `{ filter: { 'answers.value': { $regex: escaped, $options: 'i' } } }` or `{ filter: null }`.

## 2. Controller Integration (`server/src/controllers/responseController.js`)
- `getResponses`, `getAnalytics`, and `exportResponses` all parse `search` from `req.query` via `buildSearchFilter(search)`.
- Invalid `search` values return HTTP 400 before any database query or streaming header is sent.
- Combined with `formId`, `commitStatus: { $ne: 'pending' }`, and `createdAt` (date-range filter).
- Single document-level condition prevents duplicate responses when multiple answers match.
