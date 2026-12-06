# Maintenance Worker Identity

- Standalone CLI uses `StorageJournalMigrationLease` (`_id: 'storage_journal_retention_migration'`, `ownerId`, monotonic `fenceEpoch`, `expiresAt`) rather than impersonating an HTTP `InstanceLease`.
- `dbTransaction.js` (`assertInstanceLeader`, `verifyTransactionalFence`) remains completely unchanged for all application callers.
