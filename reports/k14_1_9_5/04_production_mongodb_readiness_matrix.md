# 04 — Production MongoDB Readiness Matrix

**Phase:** K.14.1.9.5  
**Status:** Production-specific items are **UNVERIFIED — OPERATOR EVIDENCE REQUIRED**.

---

| ID | Requirement | Why It Matters | Safe Verification | Pass Condition | Blocks Dry-Run? | Blocks Apply? | Status |
|---|---|---|---|---|---|---|---|
| DB-01 | Production DB Identity | Prevent targeting staging/dev | Sanitized `MONGO_URI` + `db.getName()` | Exact prod DB name | Yes | Yes | UNVERIFIED |
| RS-01 | Replica-Set Topology | Transactions require replica set | `rs.status()` (read-only) | Healthy `PRIMARY` + `SECONDARIES`, lag `< 10s` | Yes | Yes | UNVERIFIED |
| RS-02 | MongoDB Version & WiredTiger | Snapshot isolation & `w: 'majority'` | `db.version()`, `db.serverStatus().storageEngine` | MongoDB 7.0+ (or 4.2+ WiredTiger) | Yes | Yes | UNVERIFIED |
| RS-03 | `transactionLifetimeLimitSeconds` | Prevent batch tx timeout | `db.adminCommand({ getParameter: 1, transactionLifetimeLimitSeconds: 1 })` | `>= 60` (or batch size tuned) | No | Yes | UNVERIFIED |
| IDX-01 | `idx_storage_journal_ttl_vacuum` | Verify TTL index on `storage_operations` | `db.storage_operations.getIndexes()` | `{ vacuumAt: 1 }`, `expireAfterSeconds: 0` | Yes | Yes | UNVERIFIED |
| IDX-02 | `idx_migration_ledger_unique_doc` | Prevent duplicate ledger entries | `db.storage_journal_migration_ledger.getIndexes()` | Unique `{ migrationId: 1, journalId: 1 }`, no TTL | No | Yes | UNVERIFIED |
| BKP-01 | Pre-Migration Backup/Snapshot | `TTLMonitor` deletions are irreversible | Operator backup ticket/timestamp | Verified recent snapshot | No | Yes | UNVERIFIED |
