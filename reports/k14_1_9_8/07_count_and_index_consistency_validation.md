# 07 — Count and Index Consistency Validation

Enforces non-negative integer counts, `expiredEligibleCount + futureEligibleCount <= eligibleCount` (and `===` when `exhaustiveEligibilityCheck === true`), `byStatus` sum reconciliation, `idx_storage_journal_ttl_vacuum` (`expireAfterSeconds: 0`), `idx_migration_ledger_unique_doc` (`unique: true`), and `ledgerHasTtlIndex === false`.
