# Crash Recovery and Fault Injection

- Tested in `storageJournalRetentionMigrationService.test.js` (`MongoMemoryReplSet`):
  - Mid-flight crash between batches & clean resume.
  - `TTLMonitor` deletion between discovery and tx (`REQUIRES_RECONCILIATION`, never `VERIFIED`).
  - Expired lease takeover (`fenceEpoch` incremented) & stale-owner fencing inside tx.
  - `Promise.all` concurrent lease acquisition (single winner).
