# Recovery Verifier Integrity

- `storageJournalRetentionMigrationService.test.js` verifies migrated `COMMITTED` records (`vacuumAt: null`) pass `verifyRecoverySet` Stage D with zero `UNJOURNALED_OBJECT_DETECTED` or `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` errors.
