# 04. Backend Filtering Consistency

## 1. Overview
In Milestone 10, the Paperless AI endpoints (`GET /api/ai/forms/:id/summary`, `GET /api/ai/forms/:id/themes`, and `POST /api/ai/forms/:id/categorize`) were brought into full alignment with the response retrieval endpoints (`GET /api/forms/:id/responses` and `GET /api/forms/:id/responses/export`).

## 2. Common Implementation via `server/src/utils/dateRange.js`
Before M10, `responseController.js` contained internal date-parsing logic while `aiController.js` had a separate, less strict parser based on standard `new Date()`. This divergence caused subtle behavioral discrepancies:
- `aiController.js` used `$lte` on whole dates instead of the standardized half-open boundary `$lt (endDate + 1 day)`.
- `aiController.js` silently accepted non-existent calendar dates like `2026-02-30` (rolling over into March) rather than failing closed with HTTP 400.
- `aiController.js` did not validate that `startDate <= endDate`.

In M10, `server/src/utils/dateRange.js` was introduced as the single source of truth:
```javascript
export const buildDateRangeFilter = (startDate, endDate) => {
  const filter = {};
  if (!startDate && !endDate) return filter;

  let startUtc = null;
  let endUtc = null;

  if (startDate) {
    if (isIsoDateTime(startDate)) {
      startUtc = new Date(startDate);
      if (Number.isNaN(startUtc.getTime())) {
        throw new Error('Invalid startDate parameter');
      }
    } else {
      startUtc = parseUtcDateOnly(startDate);
      if (!startUtc) {
        throw new Error('Invalid startDate parameter');
      }
    }
  }

  if (endDate) {
    if (isIsoDateTime(endDate)) {
      endUtc = new Date(endDate);
      if (Number.isNaN(endUtc.getTime())) {
        throw new Error('Invalid endDate parameter');
      }
    } else {
      endUtc = parseUtcDateOnly(endDate);
      if (!endUtc) {
        throw new Error('Invalid endDate parameter');
      }
    }
  }

  if (startUtc && endUtc && startUtc.getTime() > endUtc.getTime()) {
    throw new Error('startDate must be before or equal to endDate');
  }

  filter.createdAt = {};
  if (startUtc) {
    filter.createdAt.$gte = startUtc;
  }
  if (endUtc) {
    if (isIsoDateTime(endDate)) {
      filter.createdAt.$lte = endUtc;
    } else {
      const nextDayUtc = new Date(endUtc.getTime() + 24 * 60 * 60 * 1000);
      filter.createdAt.$lt = nextDayUtc;
    }
  }

  return filter;
};
```

## 3. Dataset Construction in `aiController.js`
The helper function `buildSafeResponseDataset(formId, startDate, endDate)` now leverages `buildDateRangeFilter`:
```javascript
const dateFilter = buildDateRangeFilter(startDate, endDate);
const query = {
  formId,
  ...dateFilter,
};
```
If `buildDateRangeFilter` throws an error due to invalid format, non-existent calendar date, or reversed range, `buildSafeResponseDataset` catches the error and throws an error with `status = 400`. The outer endpoint handler maps this directly to HTTP 400:
```javascript
return res.status(error.status || 500).json({
  message: error.message || 'Failed to generate AI summary',
});
```

## 4. Verification Evidence
1. **Identical Query Shapes:** A response query with `startDate=2026-06-01&endDate=2026-06-30` produces:
   `createdAt: { $gte: 2026-06-01T00:00:00.000Z, $lt: 2026-07-01T00:00:00.000Z }` in both `responseController.js` and `aiController.js`.
2. **Rejection Parity:**
   - `startDate=2026-02-30` returns HTTP 400 across all response and AI endpoints.
   - `startDate=2026-12-01&endDate=2026-11-01` returns HTTP 400 across all response and AI endpoints.
