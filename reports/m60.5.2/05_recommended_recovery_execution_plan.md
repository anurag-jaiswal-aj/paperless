# M60.5.2 — Recommended Recovery Execution Plan (Not Executed)

1. Delete **only** `_id: ObjectId('6b102765104fe7f1d2d452d0')` (`m60-gate3-46861882@example.invalid`) from `paperless_staging.users` (`deletedCount === 1`).
2. Re-run Gate 3 (`POST /api/auth/register`), extracting `token` from `Set-Cookie` in memory (never printed/persisted) and passing `Authorization: Bearer <token>` on `GET /api/auth/me`, `POST /api/forms`, `PUT /api/forms/:id`, `GET /api/forms/:id`, `POST /api/responses/:formId`, and `GET /api/responses/:formId`.
3. **Required Approval Wording**: *"Authorize Gate 3 recovery: delete synthetic user 6b102765104fe7f1d2d452d0 in paperless_staging and complete Gate 3 synthetic data seeding."*
