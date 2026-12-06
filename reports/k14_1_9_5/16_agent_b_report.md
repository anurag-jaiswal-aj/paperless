# 16 — Agent B Report: MongoDB and TTL Operational Prerequisites

**Phase:** K.14.1.9.5  
**Agent:** Agent B (Read-Only Research)

---

## Summary of Findings

- **Source-Verified:** `storage_operations` defines `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }`, `expireAfterSeconds: 0`); `storage_journal_migration_ledger` defines `idx_migration_ledger_unique_doc` (`{ migrationId: 1, journalId: 1 }`, no TTL). Compose uses `mongo:7.0` with `--replSet rs0`.
- **Production-Unverified (Operator Evidence Required):**
  1. `rs.status()` & `db.hello()` (healthy primary, acceptable lag).
  2. `db.version()` & WiredTiger journaling.
  3. `transactionLifetimeLimitSeconds` sufficient for `--batch-size 500`.
  4. Live `getIndexes()` on `storage_operations` and `storage_journal_migration_ledger`.
  5. Pre-migration backup/snapshot confirmation.
