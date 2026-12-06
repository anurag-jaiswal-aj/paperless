# 12 — Operator Evidence Collection Package

**Phase:** K.14.1.9.5  
**IMPORTANT:** All commands below are **NOT TO BE EXECUTED IN THIS MILESTONE**. Sanitize hostnames/credentials before attaching to tickets.

---

| Evidence Item | Read-Only Command / Method | Redact | Pass Condition |
|---|---|---|---|
| Replica-set health | `rs.status()` | Hostnames/IPs if sensitive | Healthy `PRIMARY` + `SECONDARIES`, lag `< 10s` |
| MongoDB version & engine | `db.version()`, `db.serverStatus().storageEngine` | None | MongoDB 7.0+ / WiredTiger |
| Transaction lifetime | `db.adminCommand({ getParameter: 1, transactionLifetimeLimitSeconds: 1 })` | None | `>= 60` |
| `storage_operations` indexes | `db.storage_operations.getIndexes()` | None | `idx_storage_journal_ttl_vacuum` present (`expireAfterSeconds: 0`) |
| Ledger indexes | `db.storage_journal_migration_ledger.getIndexes()` | None | `idx_migration_ledger_unique_doc` present, **no TTL** |
| App/worker versions | Deployment image tag / git SHA check | Secrets | All instances on **K.14.1.7+** |
| Backup/snapshot | Cloud/ops snapshot ticket | None | Recent verified snapshot |
| Dry-run output | `node scripts/migrateHistoricalStorageJournalRetention.js --dry-run` | `MONGO_URI` | JSON captured; `malformedCount === 0` (or triaged) |
