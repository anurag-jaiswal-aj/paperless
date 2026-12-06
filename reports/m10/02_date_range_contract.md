# Date Range Contract Specification (M10)

## 1. Specification

Milestones M7 and M7.1 established the Paperless UTC Date-Range Filtering Contract:
1. **Date-Only Format**: Must strictly match `YYYY-MM-DD` (`^(\d{4})-(\d{2})-(\d{2})$`).
2. **UTC Semantics**: Parsed explicitly as UTC calendar dates (`Date.UTC(year, month - 1, day)`). Browser-local time offsets must never shift date boundaries.
3. **Inclusive Start Date**: Filtered via `$gte: 00:00:00.000Z` on the specified start calendar day.
4. **Inclusive End Date via Half-Open Bound**: For date-only inputs, the end date is inclusive of the entire calendar day by setting an exclusive upper bound `$lt: 00:00:00.000Z` of the following day (adding 24 hours). If an exact ISO timestamp is provided, `$lte` is utilized.
5. **Calendar Validity**: Invalid dates such as `2026-02-30` or `2026-04-31` fail strict calendar reconciliation (`d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day`) and return an error.
6. **Order Validation**: If both dates are provided, `startDate > endDate` is rejected with an explicit error.
7. **Pending Exclusions**: Filtered datasets exclude uncommitted pending submissions (`commitStatus: { $ne: 'pending' }`).

## 2. Shared Implementation Architecture

In `server/src/utils/dateRange.js`:
- `parseUtcDateOnly(str)`: Reconciles Gregorian calendar boundaries in pure UTC.
- `buildDateRangeFilter(startDate, endDate)`: Constructs the canonical MongoDB query object `{ $gte, $lt }` or returns descriptive errors (`Invalid startDate parameter`, `Invalid endDate parameter`, `startDate cannot be after endDate`).

Reused by:
- `responseController.js`: `getResponses`, `getResponseAnalytics`, `exportResponses`.
- `aiController.js`: `buildSafeResponseDataset` (shared by `responseSummaryHandler`, `responseThemesHandler`, `responseCategorizeHandler`).
