# 06 — Observability Verification

- `getStorageJournalStatusSnapshot()` (`storageReconciliationService.js:713-793`) uses bounded `StorageJournal.aggregate(..., { maxTimeMS: 2000 })`, excludes terminal records from `oldestUnresolvedAt`, exposes no raw keys/buckets/`errorDetails`/credentials, and degrades gracefully on DB failure.
