# M7.1 — Boundary Analysis

- `parseUtcDateOnly` validates `YYYY-MM-DD` without calendar rollover (`2023-02-29` -> `NaN` -> HTTP `400`; `2024-02-29` -> valid leap day).
- Date-only `startDate` -> `$gte` `00:00:00.000Z`.
- Date-only `endDate` -> `$lt` next-day `00:00:00.000Z` (half-open interval).
- Reversed ranges (`start >= endExclusive` or `start > endInclusive`) -> HTTP `400`.
