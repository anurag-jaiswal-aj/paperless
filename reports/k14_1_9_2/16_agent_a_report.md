# Agent A Report — TTLMonitor & Evidence Preservation (K.14.1.9.2)

- F-01 remediated via `{ vacuumAt: 1, _id: 1 }` sort, in-transaction `StorageJournal.findOne` re-read, `matchedCount === 1` check, and `REQUIRES_RECONCILIATION` ledger status for missing records.
