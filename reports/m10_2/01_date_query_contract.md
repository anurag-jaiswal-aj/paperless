# 01. Date Query Contract

## 1. Parameter Specifications

| Parameter | Type | Required | Valid Example | Invalid Example | Error Response |
|---|---|---|---|---|---|
| `startDate` | String | No | `"2026-06-01"`, `"2026-06-01T00:00:00.000Z"` | `["2026-06-01"]`, `{"$gt": ""}`, `123`, `true` | 400: `Invalid startDate parameter: must be a string` |
| `endDate` | String | No | `"2026-06-30"`, `"2026-06-30T23:59:59.000Z"` | `["2026-06-30"]`, `{"gt": ""}`, `123`, `false` | 400: `Invalid endDate parameter: must be a string` |

## 2. Empty String Policy
- If `startDate` or `endDate` is missing (`undefined` / `null`) or is an empty/whitespace string (`""` / `"   "`), it is parsed as `null`.
- If both start and end evaluate to `null`, `buildDateRangeFilter` returns `{ filter: null }`, leaving the query completely unfiltered.
- This preserves standard web form behavior where clearing date inputs sends empty string parameters.

## 3. Date Validation Invariants
- Date-only strings must match `YYYY-MM-DD` and represent a real UTC calendar day. Non-existent days (`2026-02-30`, `2026-02-29` in non-leap years) return HTTP 400.
- ISO timestamps must strictly match ISO-8601 format with explicit timezone (`Z` or `[+-]HH:MM`) and valid calendar day boundaries. Numeric strings (`"12345"`), timezone-less strings (`"2026-06-01T12:00:00"`), and overflow timestamps (`"2026-02-30T00:00:00Z"`) return HTTP 400.
- Date-only end dates apply a half-open boundary: `$lt: nextDayUtcMidnight`.
- ISO timestamps apply `$lte: timestamp`.
- `startDate > endDate` returns HTTP 400 (`startDate cannot be after endDate`).
