# Proposed Migration Specification (Not Executed)

- **Collection:** `storage_operations`
- **Index:** `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }`, `expireAfterSeconds: 0`)
- **Predicate:** `{ status: 'COMMITTED', vacuumAt: { $ne: null } }`
- **Update:** `{ $set: { vacuumAt: null } }`
- **Execution Mode:** Bounded batch loop (500–1,000 `_id`s per batch) after all app instances are on K.14.1.7+.
- **Post-Migration Validation:** `db.storage_operations.countDocuments({ status: 'COMMITTED', vacuumAt: { $ne: null } }) === 0`.
