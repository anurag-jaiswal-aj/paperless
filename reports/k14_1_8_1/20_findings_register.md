# Findings Register

1. **Predicate Correction:** `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` replaces `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` to exclude malformed non-Date BSON types while covering 100% of TTL-eligible `COMMITTED` records.
2. **Idempotency:** Proven (`run2Matched: 0, run2Modified: 0`).
3. **Irreversibility:** Requires a pre-migration ledger for rollback.
