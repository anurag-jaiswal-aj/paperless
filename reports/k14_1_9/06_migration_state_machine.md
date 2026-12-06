# Migration State Machine

- `LEDGER_RECORDED` -> `VERIFIED` (atomic `withRequiredTransaction` records `LEDGER_RECORDED` and sets `StorageJournal.vacuumAt = null`; post-batch verification marks `VERIFIED`).
- `FAILED` / `REQUIRES_RECONCILIATION` reserved for anomalous states.
