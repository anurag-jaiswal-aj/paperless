# Transaction Retry and Ambiguous Commit

- `session.withTransaction` retries `TransientTransactionError` / `UnknownTransactionCommitResult` with stable `ownerId` and `fenceEpoch`.
- `StorageJournalMigrationLedger` uses `$setOnInsert` + unique `{ migrationId, journalId }`.
