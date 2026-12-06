# 06. Backend Regression Results

## 1. Execution Evidence (Vitest v5.0.3)
Command:
```bash
npx vitest run server/src/utils/searchQuery.test.js server/src/controllers/responseController.test.js
```
- **Exit Code:** 0
- **Test Files:** 2 passed, 2 total
- **Tests:** 154 passed, 154 total (`searchQuery.test.js`: 9/9, `responseController.test.js`: 145/145)
- **Duration:** 20.81s

## 2. Coverage
- `searchQuery.test.js`: `escapeRegex`, `parseSearchParam` (missing, empty, whitespace, trim, non-string, >200 chars), `buildSearchFilter`.
- `responseController.test.js` (M11 suite): missing/blank search, case-insensitive + trimmed match, multiple matching answers without duplicates, literal regex metacharacters, combined search + date range, analytics consistency, CSV/JSON export consistency, file object exclusion, pending exclusion, cross-form isolation, `403` authorization, and `400` on array/object/oversized search.
