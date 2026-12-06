# 02. Shared Date-Range Verification

## 1. Codebase Architecture
`server/src/utils/dateRange.js` provides the canonical implementation of date-range validation and MongoDB filter construction:
- `parseUtcDateOnly(str)`:
  - Regex `/^(\d{4})-(\d{2})-(\d{2})$/` extracts `[year, month, day]`.
  - Instantiates `new Date(Date.UTC(year, month - 1, day))`.
  - Verifies UTC components match input exactly; returns `NaN` on invalid calendar dates (e.g. `2026-02-29`, `2026-02-30`, `2026-04-31`), preventing silent date rollover.
- `buildDateRangeFilter(startDate, endDate)`:
  - Returns `{ filter: null }` if neither date is supplied.
  - Generates inclusive `$gte: start` for `startDate`.
  - Generates half-open `$lt: nextDayUtc` for date-only `endDate` (`+ 24 * 60 * 60 * 1000`).
  - Generates inclusive `$lte: endInclusive` for ISO timestamps.
  - Enforces start $\le$ end; returns `{ error: 'startDate cannot be after endDate' }` on inverted ranges.

## 2. Parity Across Controllers
Both `responseController.js` and `aiController.js` consume `buildDateRangeFilter`:
- In `responseController.js`:
  - Applied to `getResponses`, `getResponseAnalytics`, `exportResponses`.
  - Returns HTTP 400 `{ success: false, message: dateError }` on invalid or reversed dates.
- In `aiController.js`:
  - Applied in `buildSafeResponseDataset(form, options)`.
  - Throws `Error(dateError)` with `err.statusCode = 400`, mapped to HTTP 400 by Express handlers.
- Both exclude uncommitted pending responses (`commitStatus: { $ne: 'pending' }`).
- Both constrain queries by `formId`.
