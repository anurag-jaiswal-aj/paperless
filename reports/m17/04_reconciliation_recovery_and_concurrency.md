# 04 — Reconciliation Recovery and Concurrency

- `claimForReconciliation` and `markDeadLetter` use atomic CAS filters on `operationId`, `status`, `epoch`, and `lockedBy`.
- `DEAD_LETTER` is excluded from `reconcileBatch` and `claimForReconciliation` `$in` status lists, preventing automatic retries across worker restarts while preserving metadata and `errorDetails`.
