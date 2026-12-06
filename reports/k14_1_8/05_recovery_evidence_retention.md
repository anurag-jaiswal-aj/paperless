# Recovery Evidence Retention

- `recoveryVerifier.js` (Stage D, lines 1179–1321) requires `COMMITTED` `StorageJournal` records for every live `Response` attachment and MinIO inventory object (`enforceTwoWayReconciliation = true`).
- Expiring `COMMITTED` records causes false-positive `UNJOURNALED_OBJECT_DETECTED` `FAIL` decisions on healthy recovery sets.
- `MAX_MONGO_BYTES = 100 MB` (`recoveryVerifier.js:92`) is an operational growth ceiling to monitor.
