# Stale Worker Transaction Timeline

1. Worker A acquires `fenceEpoch: 1` and enters `runLeaseFencedTransaction`.
2. Worker B takes over (`fenceEpoch: 2`) on `StorageJournalMigrationLease`.
3. If Worker A's snapshot is after takeover, `updateOne` matches `0` -> `LEASE_LOST`. If Worker A's snapshot predates takeover, `updateOne` hits WiredTiger `WriteConflict`, aborts, and retry sees `matchedCount: 0` -> `LEASE_LOST`.
