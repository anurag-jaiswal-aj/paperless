# Migration Lease and Fencing

- `acquireMigrationLease`: Atomic `findOneAndUpdate` with monotonic `fenceEpoch` increment (`(existing?.fenceEpoch || 0) + 1`).
- In-transaction fencing: `StorageJournalMigrationLease.findOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch, expiresAt: { $gt: now } }).session(session)` aborts with `MigrationLeaseError` if stolen or expired.
