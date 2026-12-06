# Adversarial Test Quality

- `storageJournalRetentionMigrationService.test.js` (9/9 on `MongoMemoryReplSet`): real transactions for dry-run, apply safeguards, bounded batching + idempotency, concurrent lease rejection, expired takeover, `Promise.allSettled` race, `recoveryVerifier.js` Stage D, plus deterministic `onBeforeBatch` fault injection for crash/resume, `TTLMonitor` deletion, and stale-worker takeover.
