# 04. Submission Concurrency and Reservation Audit

- `submitResponse` checks `lockedForm.settings.maxResponses` inside `withRequiredTransaction` (replica-set snapshot isolation + `Form` write lock via `SubmissionReservationManager.finalize`).
- Verified in `responseController.test.js` (`M13.1`): two concurrent submissions at `maxResponses = 1` yield `[201, 403]` (`FORM_MAX_RESPONSES_REACHED`), `committedCount === 1`, `activeSubmissions === 0`, and idempotent retry returns `200` without exceeding `maxResponses`.
