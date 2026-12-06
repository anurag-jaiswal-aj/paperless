# F-01 TTLMonitor Race Audit

- **Status:** **CLOSED**. `{ vacuumAt: 1, _id: 1 }` sort prioritizes imminent expirations; in-tx `StorageJournal.findOne` routes missing docs to `REQUIRES_RECONCILIATION`; `matchedCount === 1` is asserted on `StorageJournal.updateOne`.
