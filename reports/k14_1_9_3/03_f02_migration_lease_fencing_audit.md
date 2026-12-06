# F-02 Migration Lease Fencing Audit

- **Gap Confirmed:** `StorageJournalMigrationLease.findOne(...)` (`storageJournalRetentionMigrationService.js:281-286`) under `snapshot` isolation does not acquire a write lock or register a WiredTiger write-conflict if Worker B steals the lease after Worker A's snapshot read.
- **Required Fix:** Replace `findOne` with conditional `StorageJournalMigrationLease.updateOne({ _id: MIGRATION_LEASE_ID, ownerId, fenceEpoch: lease.fenceEpoch, expiresAt: { $gt: now } }, { $set: { renewedAt: now } }, { session })` and assert `matchedCount === 1`.
