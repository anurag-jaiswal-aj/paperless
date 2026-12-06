# Transactional Lease Fencing Implementation

- `server/src/models/storageJournalMigrationLease.js:49-53`: `txFenceSeq`.
- `server/src/services/storageJournalRetentionMigrationService.js:281-297`: `StorageJournalMigrationLease.updateOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }, { $set: { renewedAt: now }, $inc: { txFenceSeq: 1 } }, { session })` + `matchedCount !== 1` -> `MigrationLeaseError('LEASE_LOST')`.
