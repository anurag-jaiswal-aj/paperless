# M60.7.3 — Index Integrity Verification

Verified indexes on `paperless_staging`:
- `users`: `_id_`, `email_1`, `resetPasswordToken_1_resetPasswordExpire_1`
- `forms`: `_id_`, `ownerId_1`, `ownerId_1_createdAt_-1`, `ownerId_1_createdAt_-1__id_-1`, `status_1_deletionProgress.leaseExpiresAt_1`, `status_1_activeSubmissions_1`
- `questions`: `_id_`, `formId_1`, `formId_1_order_1`
- `responses`: `_id_`, `formId_1`, `formId_1_createdAt_-1`, `formId_1_createdAt_-1__id_-1`, `formId_1_idempotencyKey_1`, `formId_1_answers.value.key_1`
