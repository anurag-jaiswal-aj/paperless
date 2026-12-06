# M7 — Date-Range Contract

- Query parameters: `startDate` and `endDate` (optional, `YYYY-MM-DD` or ISO-8601).
- `startDate` only: `createdAt >= startDate`.
- `endDate` only: `createdAt <= endDate` (`YYYY-MM-DD` normalized to `T23:59:59.999Z` UTC).
- Both: inclusive range `[startDate, endDate]`.
- Invalid dates or `startDate > endDate`: HTTP `400`.
