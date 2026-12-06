# Phase 2D.1K.14.1.7.6: Deliverable 18 — Remaining Assumptions & Limitations

## 1. Single PutObject vs Multipart Upload Ceiling

- **Current Architecture**: Uploads are transmitted via single S3 `PutObjectCommand`.
- **Ceiling**: AWS S3 natively supports up to 5 GB in a single `PutObjectCommand`. Because Paperless form attachments are capped at 5 MB to 10 MB, single `PutObjectCommand` is completely sufficient and avoids the high buffer overhead of multipart uploads (which require $\ge 5\text{ MB}$ per part).
- **Multipart Boundary**: If Paperless introduces multi-hundred-megabyte or gigabyte file uploads in future phases, `@aws-sdk/lib-storage` with explicit concurrency and buffer bounding will be required.

## 2. Historical F-04 StorageJournal Retention Status

- **Status**: **`BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`**
- In accordance with non-negotiable safety constraints, `scripts/migrateHistoricalStorageJournalRetention.js` remains **strictly unexecuted**.
- Historical documents in `storage_operations` retaining `vacuumAt: Date` values remain vulnerable to MongoDB TTL deletion by `idx_storage_journal_ttl_vacuum` until live production execution of the migration is authorized during a planned maintenance window.

## 3. Host System Network Timeouts

- Network timeouts during S3 communication (`S3_DEFAULT_TIMEOUTS.UPLOAD_TIMEOUT_MS = 30000ms`) transition the journal to `AMBIGUOUS` with a 40-second cooling-off quarantine.
- The reconciler relies on monotonic clock accuracy and AWS/MinIO API responsiveness to resolve ambiguous records via dual HEAD probes.
