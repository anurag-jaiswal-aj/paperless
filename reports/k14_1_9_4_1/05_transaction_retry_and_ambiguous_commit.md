# Transaction Retry and Ambiguous Commit

- `session.withTransaction` retries `TransientTransactionError` / `UnknownTransactionCommitResult` with stable `ownerId` and `fenceEpoch`.
- Ledger uses `$setOnInsert` + unique `{ migrationId, journalId }`.
