# Final Migration Predicate Decision — Phase K.14.1.8.1

**Verdict:** `PREDICATE VERIFIED — READY FOR SEPARATE OPERATIONAL REVIEW`

1. **Original Predicate (`$ne: null`):** Matches malformed non-Date BSON types (`F06`–`F10`, `F12`) and misses nothing TTL-eligible.
2. **Recommended Corrected Predicate:** `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` -> `{ $set: { vacuumAt: null } }`.
3. **Idempotency:** Strictly idempotent.
4. **Reversibility:** Not reversible without a pre-migration ledger.
5. **Concurrent Old Instances:** Create a re-introduction risk; must be upgraded first.
6. **Production Execution:** Ready for separate operational review and authorization.
