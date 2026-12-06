# M7 — Remaining Limitations

- Date-only `YYYY-MM-DD` inputs from `<input type="date">` are interpreted in UTC (`00:00:00.000Z` to `23:59:59.999Z`) rather than the browser's local timezone offset.
- AI summary/theme/categorization endpoints were not modified to accept date-range filters in M7.
