# Crash Recovery and Ambiguous Commit Audit

- Tested mid-flight crash between batches (`storageJournalRetentionMigrationService.test.js`).
- `session.withTransaction` retries `TransientTransactionError` / `UnknownTransactionCommitResult`; idempotent `$setOnInsert` + `vacuumAt: { $type: 'date' }` filter prevent duplicate ledger entries.
