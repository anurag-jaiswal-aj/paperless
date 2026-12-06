# 02. Submission Lifecycle Enforcement

- **Scheduling & Closure (`submitResponse`):** Enforces `FORM_MANUALLY_CLOSED`, `FORM_NOT_YET_OPEN`, and `FORM_SCHEDULE_CLOSED` using server time (`new Date()`).
- **`maxResponses` Concurrency Guarantee:** Checked inside `withRequiredTransaction` via `Response.countDocuments({ formId, commitStatus: { $ne: 'pending' } }).session(session)` alongside `SubmissionReservationManager.finalize` (which acquires a WiredTiger write lock on `Form`), preventing concurrent over-submission.
- **Email Notification:** `notifyOnSubmission: false` skips the async `setImmediate` owner email.
