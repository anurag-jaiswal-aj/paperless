# 02 — Backend Architecture and Reliability Audit

- **M17/M17.1/M17.2 Closure Verified:** `StorageJournal` (`idx_storage_journal_ttl_vacuum`, `DEAD_LETTER`, `claimForReconciliation`) and `StorageReconciliationService` (`assertWorkerLeaseBeforeDeletion`, `computeBackoffDelayMs`, `getStorageJournalStatusSnapshot`) are closed and verified.
- **Health & Readiness (`server.js:205-352`):** `/health` (liveness) and `/health/ready` (readiness: shutdown, MongoDB ping + transactions, S3 bucket access, optional progressive login) are implemented.
- **Confirmed Reliability Gaps (Non-Blocking):**
  1. `submitResponse` (`responseController.js:1162-1180`) dispatches notification emails via untracked `setImmediate`, which can be dropped on immediate shutdown.
  2. Concurrent duplicate `Idempotency-Key` requests at `maxResponses - 1` (`responseController.js:947-963`) can hit `FORM_MAX_RESPONSES_REACHED` before reaching `Response.create` `11000` idempotency recovery.
