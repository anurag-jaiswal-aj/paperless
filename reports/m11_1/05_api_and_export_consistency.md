# 05. API and Export Consistency

- `GET /api/responses/:formId`, `GET /api/responses/:formId/analytics`, and `GET /api/responses/:formId/export` (CSV & JSON) all use `buildDateRangeFilter` and `buildSearchFilter`.
- Pagination records and total counts use identical `query` objects.
- Ownership (`403`), pending exclusion (`commitStatus: { $ne: 'pending' }`), and deletion guards (`409`) remain enforced.
- AI endpoints remain date-range-only.
