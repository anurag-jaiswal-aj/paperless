# TTLMonitor Safety Design

- Batch discovery sorts by `{ vacuumAt: 1, _id: 1 }` to prioritize expired/imminent records.
- Inside `runLeaseFencedTransaction`, each record is re-read via `StorageJournal.findOne({ _id: doc._id, status: 'COMMITTED', vacuumAt: { $type: 'date' } }).session(session)`.
- If missing (deleted by `TTLMonitor`), ledger records `REQUIRES_RECONCILIATION` (`JOURNAL_MISSING_OR_CHANGED_BEFORE_TX`) and never marks `VERIFIED`.
- `StorageJournal.updateOne` asserts `matchedCount === 1`.
