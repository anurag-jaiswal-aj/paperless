# Final Acceptance Matrix

| Area | Status | Notes |
|---|---|---|
| F-01 (`TTLMonitor` race) | **CLOSED** | In-tx `findOne`, `matchedCount === 1`, `REQUIRES_RECONCILIATION` |
| F-02 (Stale-worker fencing) | **OPEN (CRITICAL)** | Read-only `findOne` in snapshot tx; needs conditional `updateOne` |
| F-03 (Journal/ledger atomicity) | **CLOSED** | Atomic `VERIFIED` inside `session.withTransaction` |
| F-04 (Adversarial tests) | **CLOSED** | 9/9 on `MongoMemoryReplSet` |
| CLI & Runbook | **OBSERVATION (F-05)** | `parseArgs` ignores unknown flags |
