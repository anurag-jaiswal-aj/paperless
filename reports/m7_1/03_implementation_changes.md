# M7.1 — Implementation Changes

1. `server/src/controllers/responseController.js`: Added `parseUtcDateOnly` and updated `buildDateRangeFilter` to use half-open `$gte`/`$lt` for `YYYY-MM-DD` and reject calendar-rollover dates.
2. `client/src/pages/Responses.jsx`: Updated labels to `Start date (UTC)`, `End date (UTC)`, and `Filtered (UTC): ...`.
3. `client/src/pages/Responses.test.jsx` & `server/src/controllers/responseController.test.js`: Updated label queries and added leap-day/rollover tests.
