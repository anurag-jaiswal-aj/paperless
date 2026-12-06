# 02 — Retry Accounting and Backoff

- `claimForReconciliation` atomically increments `reconciliationPasses` by `1`.
- `reconcileRecord` checks `passes >= maxPasses` (`MAX_RECONCILIATION_PASSES = 10`) on thrown errors, transitioning to `DEAD_LETTER` at exhaustion and `AMBIGUOUS` with `computeBackoffDelayMs(passes, options)` otherwise.
- **M17.1 Fix:** `reconcileUploadOrCopy` (`DELETE_FAILED_REQUARANTINED` at `storageReconciliationService.js:501-530`) previously swallowed `deleteFile` errors and re-quarantined for 30s indefinitely without checking `maxReconciliationPasses`. Updated it to enforce `maxPasses` -> `markDeadLetter` and use `computeBackoffDelayMs(passes, options)` with `resolveNow(options)`.
