# M7 — Timezone and Boundary Analysis

- `Response.createdAt` is stored in UTC by Mongoose.
- `YYYY-MM-DD` `startDate` parses as `00:00:00.000Z`; `YYYY-MM-DD` `endDate` is normalized to `23:59:59.999Z` so responses submitted on the end date are included.
- Full ISO-8601 timestamps with explicit offsets are preserved as-is.
