# 08 — Subagent Findings and Deferred Issues

- **Agent A (Schema/Lifecycle/TTL):** Verified `DEAD_LETTER` and `vacuumAt` across schema, queries, and `quiescenceService.js`; zero defects.
- **Agent B (Retry/Locking/Recovery):** Identified unbounded `DELETE_FAILED_REQUARANTINED` in `reconcileUploadOrCopy` — **fixed in M17.1**.
- **Agent C (Observability/Regression):** Verified `getStorageJournalStatusSnapshot()` and identified missing concurrency, stale-lock, and remote-delete interruption tests — **added in M17.1**.
- **Deferred:** `ReconciliationScheduler` `deadLetterCount` metric counter; `QUARANTINE_EXTENDED_*` bounded pass cap; live MinIO/S3 `DEAD_LETTER` integration test.
