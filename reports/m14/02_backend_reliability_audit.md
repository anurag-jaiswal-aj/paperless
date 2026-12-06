# 02. Backend and Reliability Audit

- **Verified Strengths:**
  - `withRequiredTransaction` + 3-point instance fencing + `SubmissionReservationManager` + `StorageJournal` provide strong durability and concurrency guarantees.
  - `dateRange.js` and `searchQuery.js` enforce strict string-only, calendar/ISO, null-byte, and regex-escaping boundaries.
- **Remaining Reliability & Hygiene Limitations:**
  1. Concurrent in-flight duplicate `Idempotency-Key` requests at `maxResponses` boundary can return `403` for the second in-flight request.
  2. Post-limit requests still acquire a `SubmissionReservation` (and stage S3 files if attached) before rolling back.
  3. `exportResponses` queries `Question.find` before `buildDateRangeFilter` / `buildSearchFilter`.
  4. `setImmediate` email dispatch in `submitResponse` is untracked by `quiescenceGate` / graceful shutdown.
