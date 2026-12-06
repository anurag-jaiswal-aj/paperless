# M7.1 — M7 Independent Audit

- **Timestamp:** `Response.createdAt` (UTC), indexed via `{ formId: 1, createdAt: -1, _id: -1 }`.
- **Consistency:** `getResponses`, `getAnalytics`, and `exportResponses` all use `buildDateRangeFilter`, exclude `commitStatus: { $ne: 'pending' }`, and enforce owner authorization.
- **Gaps Found:**
  1. `Responses.jsx` did not label date inputs or active badge as `(UTC)`.
  2. `buildDateRangeFilter` used `T23:59:59.999Z` (`$lte`) instead of half-open `$lt` next-day midnight, and did not reject calendar-rollover dates like `2023-02-29`.
