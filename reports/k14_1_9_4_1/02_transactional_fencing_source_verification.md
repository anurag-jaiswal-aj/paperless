# Transactional Fencing Source Verification

- `server/src/models/storageJournalMigrationLease.js:48-52`: `txFenceSeq` (`Number`, `required: true`, `default: 0`).
- `server/src/services/storageJournalRetentionMigrationService.js:283-299`: `StorageJournalMigrationLease.updateOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }, { $set: { renewedAt: now }, $inc: { txFenceSeq: 1 } }, { session })` + `matchedCount !== 1` -> `MigrationLeaseError('LEASE_LOST')`.
