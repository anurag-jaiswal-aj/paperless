# Resource and Performance Analysis

- Synthetic example (`10,000` eligible docs, `batchSize = 500`): `20` batches, bounded memory (`500` docs/batch in memory), small oplog entries, and `withRequiredTransaction` `w: 'majority'`.
- Production record counts remain `UNKNOWN` until dry-run is authorized on production.
