# Batching and Resume Design

- Bounded `_id` progression (`_id > lastProcessedId`, `.sort({ _id: 1 }).limit(batchSize)`).
- `batchSize` validated in `[1, 1000]` (default `500`).
- Restarting after crash queries remaining `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` and upserts ledger cleanly without duplicates.
