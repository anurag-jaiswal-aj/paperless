# 02 — Retry Exhaustion Regression

- Verified `reconcileUploadOrCopy` (`DELETE_FAILED_REQUARANTINED`, `storageReconciliationService.js:501-535`) and `reconcileRecord` (`catch`, `storageReconciliationService.js:167-219`) both enforce `maxReconciliationPasses` → `StorageJournal.markDeadLetter` and use `computeBackoffDelayMs` + `resolveNow`.
- Added explicit regression test in `storageReconciliationService.m17.test.js` (`enforces maxReconciliationPasses -> DEAD_LETTER on reconcileUploadOrCopy DELETE_FAILED_REQUARANTINED`).
