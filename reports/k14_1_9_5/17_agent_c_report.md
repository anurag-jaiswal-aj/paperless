# 17 — Agent C Report: Storage and Application Compatibility

**Phase:** K.14.1.9.5  
**Agent:** Agent C (Read-Only Research)

---

## Summary of Findings

1. **Current Writers:** `StorageJournal.commitInTransaction` (`storageJournal.js:324-350`) sets `vacuumAt: null`. `StorageService.deleteFile/deleteFiles` sets 7-day TTL on `CONFIRMED` deletes (not `COMMITTED`).
2. **Background Workers:** `claimForReconciliation` (`storageJournal.js:363-370`) excludes `COMMITTED`; `prefixSweepService.js` is read-only; `recoveryVerifier.js` is offline/read-only.
3. **Rolling Deployment:** All `server` and worker instances must be on **K.14.1.7+** before `--apply`.
4. **Concurrency:** `StorageJournalMigrationLease` prevents concurrent migration workers from targeting the same records.
