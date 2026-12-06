# F-01 TTL Safety Regression

- Preserved: `{ vacuumAt: 1, _id: 1 }` sort, in-tx `StorageJournal.findOne` re-read, `matchedCount === 1`, and `REQUIRES_RECONCILIATION` ledger status for missing records.
