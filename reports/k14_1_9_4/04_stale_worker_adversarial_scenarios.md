# Stale Worker Adversarial Scenarios

- Tested in `storageJournalRetentionMigrationService.test.js`:
  - Stale owner fenced inside transaction after Worker B steals lease (`MigrationLeaseError`, 0 ledger entries).
  - Expired lease takeover increments `fenceEpoch` (`10 -> 11`).
  - `Promise.all` concurrent acquisition allows single winner.
