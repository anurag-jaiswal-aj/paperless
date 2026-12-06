# 07 — Subagent Findings

- **Reviewer A (Lifecycle, TTL & Observability):** Verified `DELETE_FAILED_REQUARANTINED`, `getStorageJournalStatusSnapshot()`, and `vacuumAt` TTL invariants.
- **Reviewer B (Retry, Concurrency & Regression):** Verified `reconcileUploadOrCopy` and `reconcileRecord` retry exhaustion and CAS concurrency; identified missing explicit test for `reconcileUploadOrCopy` `DELETE_FAILED_REQUARANTINED` → `DEAD_LETTER`, which was added in M17.2.
