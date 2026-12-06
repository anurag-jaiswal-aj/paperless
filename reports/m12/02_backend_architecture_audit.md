# 02. Backend and Architecture Audit

- **Strengths:**
  - Transactional OCC form/question updates (`withRequiredTransaction` + 3-point instance fencing).
  - Durable S3/MinIO upload & deletion sagas (`StorageJournal`, `SubmissionReservationManager`, `DeletionCleanupJob`).
  - Consistent `commitStatus: { $ne: 'pending' }` and `deleting`/`delete_failed` (`409`) guards.
  - Hardened `dateRange.js` and `searchQuery.js` utilities.
- **Concrete Defects & Gaps Identified:**
  1. `formController.js:2623` (`updateQuestion`): calls `res.status(400).json(...)` inside `withRequiredTransaction`, causing a double-send `ERR_HTTP_HEADERS_SENT` if `validateQuestionValidation` fails.
  2. `responseController.js:1958` (`exportResponses`): runs `Question.find` before `buildDateRangeFilter` / `buildSearchFilter`, and silently falls back to JSON on invalid `format`.
  3. `Form.js`: lacks a `settings` subdocument (`confirmationTitle`, `confirmationMessage`, `maxResponses`, `opensAt`, `closesAt`, `notifyOnSubmission`).
  4. `responseController.js:1125-1140`: background email dispatch via `setImmediate` is untracked by `quiescenceGate` / graceful shutdown.
