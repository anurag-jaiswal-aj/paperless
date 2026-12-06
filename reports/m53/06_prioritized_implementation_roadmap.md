# M53 — Prioritized Implementation Roadmap (M54 Scope)

1. **P0 (M54): Baseline Index Migration & Drift Check:** Create `000001_baseline_indexes.mjs` (`requiresTransaction: false`) using idempotent `createIndex` + duplicate-key preflight.
2. **P0 (M54): `autoIndex: false` Configuration:** Set `autoIndex: false` in `server.js` `connectDB` (configurable via `MONGOOSE_AUTO_INDEX` if needed for dev).
3. **P1 (M54): `MongoMemoryReplSet` Tests:** Verify fresh-DB index creation, idempotency on existing indexes, and startup gate compatibility.
