# 07 — Security and Data Integrity Review

- Unresolved and `DEAD_LETTER` records retain `vacuumAt: null` and cannot be deleted by MongoDB TTL.
- `getStorageJournalStatusSnapshot` is read-only and never exposes raw storage keys, buckets, `errorDetails`, or credentials.
- M15/M15.1 `bulkDeleteResponses`, `deleteResponse`, and `journal: false` behavior preserved.
