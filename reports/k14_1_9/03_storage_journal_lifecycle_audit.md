# StorageJournal Lifecycle Audit

All 9 states verified in `server/src/models/storageJournal.js`:
- Permanent (`vacuumAt: null`): `COMMITTED` additions, `PENDING`, `CREATED`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`, uncommitted `CONFIRMED` additions.
- Finite TTL: `CONFIRMED` deletions (7d), `COMPENSATED` orphan deletes (24h), `ABANDONED` (24h).
