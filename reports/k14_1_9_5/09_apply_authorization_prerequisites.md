# 09 — Apply Authorization Prerequisites

**Phase:** K.14.1.9.5

---

## 1. Mandatory Pre-Apply Checklist

Production `--apply` is **`BLOCKED BY MISSING OPERATOR EVIDENCE`** until all items below are satisfied:

1. Production DB identity, `rs.status()`, MongoDB version, and `transactionLifetimeLimitSeconds` verified.
2. `idx_storage_journal_ttl_vacuum` verified on `storage_operations`; `idx_migration_ledger_unique_doc` (no TTL) verified on `storage_journal_migration_ledger`.
3. All `server` and worker instances confirmed running **K.14.1.7+**.
4. Fresh, verified MongoDB backup/snapshot confirmed.
5. Separately authorized `--dry-run` executed and reviewed (`malformedCount === 0` or explicitly triaged).
6. Exact `--apply` command (`--database`, `--migration-id`, `--target-collection storage_operations`, `--batch-size 500`, `--allow-production` if needed) reviewed and approved.
7. Stop conditions and escalation owner assigned.
