# M6.1 — Response Data Integrity

- All `question.validation` checks run in the first pass of `submitResponse` before any idempotency lookup, `StorageJournal` write, or `Response.create`.
- Invalid submissions return HTTP `400`, clean up temporary `req.file` / `req.files` in `finally`, and leave zero partial `Response` documents.
- Unknown, duplicate, and cross-form `questionId`s are rejected with HTTP `400`.
