# Batching and Resume

- Bounded batches (`batchSize` in `[1, 1000]`, default `500`) sorted by `{ vacuumAt: 1, _id: 1 }` with `skippedIds` exclusion.
- Resuming after crash processes remaining `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` records without duplicate ledger entries.
