# 10 — Migration Lease and Ledger Preflight

**Phase:** K.14.1.9.5

---

## 1. Lease Preflight (`storage_journal_migration_leases`)

- Singleton `_id: 'storage_journal_retention_migration'`, default TTL `60000` ms (`DEFAULT_LEASE_TTL_MS`).
- Before `--apply`, operators should verify no active lease is held by another worker (`db.storage_journal_migration_leases.findOne({ _id: 'storage_journal_retention_migration' })`).
- If a prior worker crashed, wait `>= 60s` for `expiresAt` to pass before restarting; the new worker will increment `fenceEpoch` and fence out any stale worker via `txFenceSeq`.

## 2. Ledger Preflight (`storage_journal_migration_ledger`)

- Unique index `idx_migration_ledger_unique_doc` on `{ migrationId: 1, journalId: 1 }`; **no TTL index**.
- Before `--apply`, inspect any existing `REQUIRES_RECONCILIATION` entries from prior runs.
