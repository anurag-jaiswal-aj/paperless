# 07 — Application and Worker Compatibility

**Phase:** K.14.1.9.5  
**Source:** Agent C Report (`server/src/models/storageJournal.js`, `server/src/services/StorageService.js`, `storageReconciliationService.js`, `prefixSweepService.js`, `recoveryVerifier.js`)

---

## 1. Compatibility Summary

- **Current App Writers:** `StorageJournal.commitInTransaction` (`storageJournal.js:324-350`) sets `vacuumAt: null`. `StorageService.deleteFile/deleteFiles` sets 7-day `vacuumAt` on `CONFIRMED` deletes (not `COMMITTED`).
- **Background Workers:** `claimForReconciliation` (`storageJournal.js:363-370`) excludes `COMMITTED`. `prefixSweepService.js` is read-only. `recoveryVerifier.js` is offline/read-only.
- **Rolling Deployment Requirement:** All `server` and worker instances must be confirmed on **K.14.1.7+** before `--apply` so no legacy instance writes new `COMMITTED` records with finite `vacuumAt`.
- **Maintenance Window:** Not strictly required for correctness (bounded batches + lease fencing), but recommended if `eligibleCount` is large to minimize WiredTiger cache pressure.
