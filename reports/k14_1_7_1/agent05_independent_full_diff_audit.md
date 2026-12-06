# Deliverable 7: `agent05_independent_full_diff_audit.md`
# Agent E Report — Independent Full-Diff Adversarial Review (Phase 2D.1K.14.1.7.1)

**Reviewer:** Agent E (Strictly Read-Only Independent Full-Diff Adversarial Reviewer)  
**Subagent Conversation ID:** `58219b96-7864-4727-bb4c-edee91792c4a`  
**Scope:** Full `git diff` across 19 modified files, new services/utilities (`causalBarrierService.js`, `recoveryVerifier.js`, `recoveryVerifier.test.js`), and all 7 new test suites in `server/src/tests/causalFence/`.

---

## Executive Summary of Independent Findings

While the 7 new test suites in `server/src/tests/causalFence/` verify individual primitives in isolation, **multiple critical primitives are either unwired in production paths or contain TOCTOU / fail-open / TTL-loss gaps**:
1. **`barrierGeneration` fencing is unwired in `responseController.js:734`**.
2. **`bridgeSessionToBarrier` is dead code in production**; `reconciliationScheduler.js:337-366` leaks `barrierContext.session`; `PrefixSweepService` and `sweepAbandonedReservations` never establish any causal barrier.
3. **7-day `vacuumAt` TTL on `COMMITTED` `StorageJournal` records (`storageJournal.js:335`) & `vacuumHours: 0` on `COMPENSATED_404` (`storageReconciliationService.js:211`)** destroy recovery evidence while `Response` and S3 objects remain live; `recoveryVerifier.js` never inspects `Response` docs.
4. **Ledger divergence (`responseController.js:777`, `StorageService.js:330`)**: Swallowed `CONFIRMED` update errors + unchecked `matchedCount` allow `Response` commit without `COMMITTED` journal.
5. **Pre-quarantine crash gap (`StorageService.js:137-192`)**: `DISPATCHED` journal has `quarantinedUntil: null`, allowing immediate `COMPENSATED_404` + `deleteFile` on restart.
6. **Stale worker TOCTOU & unwired `PrefixSweepService`**: TOCTOU between `stillOwned` and `deleteFile` (`storageReconciliationService.js:388-445`); `assertStorageMutationAllowed` (`StorageService.js:96-104`) fails open on unexpected errors.

---

## Mandatory 20-Scenario Counterexample Summary

| # | Counterexample Scenario | Status | False-Abort? | Data-Loss? | Primary Source Locations |
|---|---|---|---|---|---|
| **1** | Publication commits after barrier declared aborted | **`unresolved`** (status abort prevented; `barrierGeneration` unwired) | Low | High | `responseController.js:734-738`, `submissionReservationManager.js:442-470, 871-886` |
| **2** | Callback retry adopts updated `barrierGeneration` | **`unresolved`** | None | Medium | `responseController.js:734-738`, `submissionReservationManager.js:442-470` |
| **3** | Publication uses different slot from reconciliation | **`unresolved`** (`InstanceLeaseSlot` vs `AppWorker`) | Low | High (with #4/#14/#17) | `dbTransaction.js:305`, `causalBarrierService.js:83-110` |
| **4** | Causal read misses committed publication | **`unresolved`** (`PrefixSweepService`, `sweepAbandonedReservations`, `StorageJournal.exists`, session leak) | None | High | `prefixSweepService.js:103-111, 289-336`, `submissionReservationManager.js:927, 1043`, `reconciliationScheduler.js:337-370` |
| **5** | Barrier write succeeds, ACK lost | **`prevented`** | Safe batch abort | None | `causalBarrierService.js:110-176`, `reconciliationScheduler.js:337-350` |
| **6** | Ambiguous barrier outcome triggers cleanup | **`prevented`** in `ReconciliationScheduler`; **`unresolved`** in `PrefixSweepService` / `sweepAbandonedReservations` | N/A | Medium | `reconciliationScheduler.js:337-350`, `prefixSweepService.js:289-336` |
| **7** | Process crashes before quarantine persistence | **`unresolved`** (`DISPATCHED` has `quarantinedUntil: null`) | High | High | `StorageService.js:137-192, 264-311`, `storageReconciliationService.js:165-218` |
| **8** | Quarantine expires before reconciliation completes | **`unresolved`** | Medium | High | `storageJournal.js:344-390`, `submissionReservationManager.js:793-823, 910-1048` |
| **9** | Late PUT completes after cleanup | **`unresolved`** (`COMPENSATED_404` `vacuumHours: 0`; `PrefixSweepService` unwired) | None | None (orphan leak) | `storageReconciliationService.js:204-217`, `prefixSweepService.js` |
| **10** | Response ID changes across retries | **`prevented`** (tx retry); **`unresolved`** (anonymous HTTP retry after 503; `copyFile` ignores `responseId`) | None | None (dup risk) | `responseController.js:571-572, 645`, `StorageService.js:264-280` |
| **11** | Duplicate idempotency key creates duplicate publication | **`prevented`** (compound partial unique index + E11000) | None | None | `response.js:65-68`, `responseController.js:486-514, 862-898` |
| **12** | Ledger event diverges from Response publication | **`unresolved`** (swallowed `CONFIRMED` err + unchecked `matchedCount`) | None | Medium | `StorageService.js:320-335`, `storageJournal.js:316-342`, `responseController.js:777` |
| **13** | Reservation finalization omits session | **`prevented`** in `submitResponse` (`finalize` defaults `session = null` without guard) | None | None | `responseController.js:761-767`, `submissionReservationManager.js:500` |
| **14** | Background worker bypasses fence | **`unresolved`** (`PrefixSweepService`, `sweepAbandonedReservations`, `assertStorageMutationAllowed` fail-open) | None | High | `prefixSweepService.js:232-242`, `StorageService.js:67-105` |
| **15** | StorageJournal TTL deletes required recovery evidence | **`unresolved`** (7d TTL on `COMMITTED`, `0h` on `COMPENSATED_404`) | N/A | Evidence loss | `storageJournal.js:195-198, 335`, `recoveryVerifier.js:1283-1292` |
| **16** | Recovery verifier returns PASS with missing historical evidence | **`unresolved`** (`recoveryVerifier.js` omits `Response` docs; `enforceTwoWayReconciliation: false` passes empty journals) | None | High | `recoveryVerifier.js:941-988, 1068-1294` |
| **17** | Stale worker deletes potentially referenced object | **`unresolved`** (TOCTOU between `stillOwned` and `deleteFile`) | None | High | `storageReconciliationService.js:388-445, 502-527` |
| **18** | Callback retry creates duplicate journal events | **`prevented`** (in-session `updateMany`) | None | None | `responseController.js:775-782`, `storageJournal.js:316-342` |
| **19** | Publication omitted from recovery ledger | **`unresolved`** (unchecked `matchedCount` + 7d TTL) | None | Evidence loss | `StorageService.js:320-335`, `storageJournal.js:316-342`, `responseController.js:777` |
| **20** | Cleanup proceeds after ambiguous commit | **`detected`** in `submitResponse`; **`unresolved`** under quarantine write failure or post-50s `sweepAbandonedReservations` secondary read | None | High | `responseController.js:814-860`, `submissionReservationManager.js:850-886, 910-1098` |
