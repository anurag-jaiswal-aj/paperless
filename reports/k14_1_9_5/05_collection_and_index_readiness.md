# 05 — Collection and Index Readiness

**Phase:** K.14.1.9.5

---

## 1. Source-Defined Schemas vs. Production State

| Collection | Model | Expected Indexes | Production Status |
|---|---|---|---|
| `storage_operations` | `StorageJournal` | `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }`, `expireAfterSeconds: 0`), `operationId` unique, reconciler/barrier indexes | **UNVERIFIED — OPERATOR EVIDENCE REQUIRED** |
| `storage_journal_migration_ledger` | `StorageJournalMigrationLedger` | `idx_migration_ledger_unique_doc` (`{ migrationId: 1, journalId: 1 }`, unique), **NO TTL index** | **UNVERIFIED — OPERATOR EVIDENCE REQUIRED** |
| `storage_journal_migration_leases` | `StorageJournalMigrationLease` | `_id` primary key, **NO TTL index** | **UNVERIFIED — OPERATOR EVIDENCE REQUIRED** |

## 2. Important Note

Schema definitions in Mongoose do not guarantee that indexes exist or are ready in production. Operators must inspect `getIndexes()` on `storage_operations` before `--dry-run` and `--apply`.
