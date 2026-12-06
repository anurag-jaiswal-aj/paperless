# 05. Backend Regression Results

## 1. Suite Execution Summary
All backend test suites were executed using Vitest v5.0.3:

```bash
npx vitest run server/src/utils/dateRange.test.js server/src/services/AIService.test.js server/src/controllers/aiController.test.js server/src/controllers/responseController.test.js
```
- **Test Files:** 4 passed, 4 total
- **Tests:** 217 passed, 217 total
- **Duration:** 19.42s
- **Exit Code:** 0

## 2. Test Breakdown
1. `server/src/utils/dateRange.test.js` (14 tests):
   - Non-string inputs (null, numbers, arrays, objects, booleans) -> rejected.
   - Non-YYYY-MM-DD strings -> null.
   - Valid UTC date-only strings -> Date.
   - Leap day 2024 vs 2026 -> valid vs NaN.
   - Invalid calendar days (`2026-02-30`) -> NaN.
   - Array and object parameters in `buildDateRangeFilter` -> explicit string error.
   - Date-only half-open `$lt` upper boundary.
   - Reversed ranges -> rejected.
2. `server/src/services/AIService.test.js` (14 tests):
   - Default categorization prompt structure verified.
   - Structured JSON category block and system prompt guardrails verified.
3. `server/src/controllers/aiController.test.js` (45 tests):
   - Rejection of array, object, and numeric date parameters with HTTP 400.
   - Verification of `allowedCategories` validation (1..15, <= 50 chars, unique).
4. `server/src/controllers/responseController.test.js` (144 tests):
   - Rejection of array and object date parameters in listing, analytics, and export with HTTP 400.
   - M7/M7.1 date consistency across CSV/JSON export.
