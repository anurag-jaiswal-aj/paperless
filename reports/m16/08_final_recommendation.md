# 08 — Final Recommendation

**Verdict:** ACCEPTED WITH LIMITATIONS

## Recommended Next Milestone: **M17 — StorageJournal TTL, Bounded Reconciliation & Observability**

- **Objective:** Close the two confirmed `StorageJournal` / `StorageReconciliationService` reliability defects before adding new product features.
- **Problem Being Solved:**
  1. `StorageJournal.confirmOperation` never sets `vacuumAt` for reconciled `DELETE_OBJECT` / `DELETE_OBJECTS` records, causing an unbounded TTL leak in `storage_operations`.
  2. `reconciliationPasses` is incremented without a max-retry cap or exponential backoff, allowing permanently failing operations to retry every 15s indefinitely.
- **Proposed Scope:**
  1. Set `vacuumAt` (e.g., `now + 7 days`) when confirming delete operations in `StorageReconciliationService.reconcileDelete` / `StorageJournal.confirmOperation`.
  2. Enforce a bounded `MAX_RECONCILIATION_PASSES` limit with exponential `quarantinedUntil` backoff and dead-letter (`ABANDONED` / `FAILED`) transition + structured alert logging.
  3. Add lightweight `StorageJournal` status/pass count observability.
  4. Add unit/integration tests for `vacuumAt` on reconciled deletes and bounded retry/backoff.
- **Explicit Exclusions:** New product features (webhooks, templates, collaboration, AI persistence), root `vitest.config.js` modernization, and CI setup.
- **Acceptance Criteria:** Reconciled delete intents receive `vacuumAt`; failing operations back off exponentially and stop retrying after `MAX_RECONCILIATION_PASSES`; all backend/frontend suites, lint, and client build pass.
