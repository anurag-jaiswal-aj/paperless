# Phase 2D.1K.14.1.7.6.1: Deliverable 20 — Remaining Assumptions & Limitations

## 1. Multer Ingress Disk Staging
- Standard HTTP file uploads continue to use Multer disk storage (`/tmp/upload-*.tmp`).
- Multer enforces an external 5 MB per-file limit.
- The stream upload starts from disk: `fs.createReadStream` $\to$ `HashingByteCounterTransform` $\to$ S3 socket.
- Memory is strictly bounded, though temporary disk space is utilized during the HTTP ingestion phase.

## 2. Historical F-04 StorageJournal Retention Status
- **Status**: **`BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`**
- `scripts/migrateHistoricalStorageJournalRetention.js` remains **strictly unexecuted**.
- Historical documents in `storage_operations` retaining `vacuumAt: Date` values remain vulnerable to MongoDB TTL deletion by `idx_storage_journal_ttl_vacuum` until live production execution of the migration is authorized during a planned maintenance window.

## 3. Single PutObject vs Multipart Boundaries
- Uploads use single S3 `PutObjectCommand`.
- Supported natively up to 5 GB by AWS S3.
- If future Paperless requirements demand multi-gigabyte uploads with multipart resumability, `@aws-sdk/lib-storage` with explicit concurrency bounding will be required.
