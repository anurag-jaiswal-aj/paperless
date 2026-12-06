# Migration Ledger State Machine

- `VERIFIED`: Atomically committed alongside `StorageJournal.vacuumAt = null`.
- `REQUIRES_RECONCILIATION`: Atomically recorded if `StorageJournal` disappeared (`TTLMonitor`) or transitioned before the transaction.
