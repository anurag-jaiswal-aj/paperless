# Historical Failure Status

- **41 Historical `SOURCE_REGRESSION` Failures:** Pre-existing failures in `quiescence*` (`RECOVERY_REQUIRED`), `storageJournal*` (`500` vs `201`), `schemaIndexes.test.js`, and `TS-E2E-SJ-01` (`vacuumAt`). None were introduced by K.14.1.7.6.5.2, and none are claimed resolved.
- **F-04 Historical Journal Retention Migration:** `scripts/migrateHistoricalStorageJournalRetention.js` remains `BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`.
