# Invariant Verification Matrix

| ID | Invariant | Status | Notes |
|---|---|---|---|
| INV-01 | Durable preservation record with original timestamp | **Partially Proven** | Fails if `TTLMonitor` deletes between discovery & tx (F-01) |
| INV-02 | No journal change before preservation | **Proven** | Atomic inside `withRequiredTransaction` |
| INV-03 | Ledger cannot expire through TTL | **Proven** | No TTL index on `storage_journal_migration_ledger` |
| INV-04 | Stale migration owner cannot mutate | **Proven** | In-tx lease check on `ownerId` + `fenceEpoch` |
| INV-05 | Two migrations cannot conflict | **Proven** | Unique `_id` lease + `MigrationLeaseError` |
| INV-06 | Progress cannot advance beyond verified updates | **Partially Proven** | `VERIFIED` update runs outside tx; F-01 ghost `VERIFIED` |
| INV-07 | Restart cannot duplicate/lose evidence | **Proven** | Unique `{ migrationId, journalId }` + `$setOnInsert` |
| INV-08 | Dry-run cannot write | **Proven** | Read-only queries only |
| INV-09 | Production apply cannot be enabled accidentally | **Proven** | Multi-flag + `allowProduction: true` gate |
| INV-10..15 | Compatibility, finite states, completion, verifier | **Partially Proven** | Blocked in prod/staging CLI by `InstanceFencedError` (F-02) |
