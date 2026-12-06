# 02 — Submission Storage Contract

Verified `submitResponse` (`responseController.js`) + `SubmissionReservationManager` (`submissionReservationManager.js`):
1. Files are staged (`staging/forms/...`) and promoted (`forms/.../responses/...`) via `storageService` before the MongoDB transaction.
2. `withRequiredTransaction` atomically locks `Form`, transitions `SubmissionReservation` `active` → `committing` → `finalized`, inserts `Response`, and calls `StorageJournal.commitInTransaction` (`CONFIRMED` → `COMMITTED`, `vacuumAt: null`).
3. On rollback before commit, `SubmissionReservationManager.release` purges staged/promoted S3 keys. On `UnknownTransactionCommitResult`, `armAmbiguousCommitQuarantine` arms 40s quarantine and returns HTTP 503.
