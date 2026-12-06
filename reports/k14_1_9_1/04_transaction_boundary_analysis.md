# Transaction Boundary Analysis

- Ledger upsert + `StorageJournal.updateOne` + lease fence check execute atomically inside `withRequiredTransaction` (`w: 'majority'`, `readConcern: 'snapshot'`).
- **Blocker:** `withRequiredTransaction` (`dbTransaction.js:254-372`) requires an active `InstanceLease` in `production`/`staging`, which a standalone CLI script does not hold (`InstanceFencedError`).
