# Findings Register

1. **F-04 (Historical `COMMITTED` `vacuumAt`):** Verified that pre-K.14.1.7 `COMMITTED` records with non-null `vacuumAt` remain exposed to `TTLMonitor` deletion until migrated.
2. **Irreversibility:** Overwriting `vacuumAt` to `null` is irreversible without a pre-migration export.
3. **Verifier Growth Ceiling:** `recoveryVerifier.js` enforces `MAX_MONGO_BYTES = 100 MB` (`line 92`).
