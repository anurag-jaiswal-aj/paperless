# M60.9.0 — 25-Index Verification Results

All 25 baseline indexes verified present in `paperless_staging` (`total_non_id_indexes: 66` including Mongoose legacy indexes):
- `users`: `email_1` (`unique`), `resetPasswordToken_1_resetPasswordExpire_1` (`sparse`) — **MATCH**
- `forms`: `ownerId_1_createdAt_-1__id_-1`, `status_1_deletionProgress.leaseExpiresAt_1`, `status_1_activeSubmissions_1` — **MATCH**
- `questions`: `formId_1_order_1` — **MATCH**
- `responses`: `formId_1_createdAt_-1__id_-1`, `formId_1_idempotencyKey_1` (`unique`), `formId_1_answers.value.key_1` — **MATCH**
- `storage_operations`: `idx_reconciler_quarantine_poll`, `idx_destination_key_status`, `idx_form_status_barrier`, `idx_response_status_lookup`, `idx_reservation_status_lookup`, `idx_startup_recovery_scan`, `idx_storage_journal_ttl_vacuum` (`expireAfterSeconds: 0`) — **MATCH**
- `app_workers`: `idx_worker_status_heartbeat_expires`, `idx_worker_id_incarnation_status`, `idx_worker_role_status` — **MATCH**
- `submissionreservations`: `idx_staging_cleanup_worker_poll`, `idx_promotion_quarantine_poll`, `idx_abandoned_reconciliation_poll` — **MATCH**
- `loginaccounts` / `loginpairs`: `idx_login_accounts_key_unique`, `idx_login_accounts_ttl_expires`, `idx_login_pairs_key_unique`, `idx_login_pairs_ttl_expires` — **MATCH**
