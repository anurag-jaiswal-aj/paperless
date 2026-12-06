# M7 — Backend Filtering Consistency

Extracted `buildDateRangeFilter(startDate, endDate)` in `server/src/controllers/responseController.js` and wired it into:
1. `getResponses`
2. `getResponseAnalytics`
3. `exportResponses`

All three endpoints enforce identical date parsing, inclusive `YYYY-MM-DD` `endDate`, `400` on invalid/reversed ranges, `commitStatus: { $ne: 'pending' }`, and form-owner authorization.
