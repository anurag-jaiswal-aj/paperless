# Deliverable 12: `adversarial_scenario_results.md`
# Evaluation of Adversarial Scenarios 01 through 25

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Adversarial Scenario Re-Assessment Matrix

Every adversarial scenario formulated across K.14.1.6.3 through K.14.1.7.1 is evaluated against the remediated codebase:

| Scenario ID | Adversarial Threat Description | Enforcing Mechanism | Remediated Outcome |
|---|---|---|---|
| **SC-01** | Concurrent publication and reconciler race on uncommitted S3 key | Exact `InstanceLeaseSlot` write fence with `w: majority, j: true` | **BLOCKED / PREVENTED** |
| **SC-02** | Stale transaction retry commits after reconciliation barrier | Reservation `barrierGeneration` mismatch aborts retry in `markCommitting` | **BLOCKED / PREVENTED** |
| **SC-03** | Asymmetric network partition during transaction commit | `isUnknownTransactionCommitResult` catches CSOT -> durable quarantine armed | **SAFE / QUARANTINED** |
| **SC-04** | Background reservation sweep purges actively committing submission | Sweep enforces `$or: [{quarantinedUntil: null}, {quarantinedUntil: {$lte: now}}]` | **PROTECTED / PREVENTED** |
| **SC-05** | Form deletion cascade deletes quarantined submission attachments | `formController.js:2165` respects `quarantinedUntil` filter | **PROTECTED / PREVENTED** |
| **SC-06** | Reconciler negative read returns false-negative due to stale secondary | Reconciler strictly enforces `readPreference: 'primary', readConcern: 'majority'` | **ELIMINATED / PREVENTED** |
| **SC-07** | Reconciler session loses causal history across barrier | `bridgeSessionToBarrier` validates `causalConsistency` & advances cluster time | **GUARANTEED / PREVENTED** |
| **SC-08** | Causal barrier mutates different collection than transaction fence | Both mutate designated `InstanceLeaseSlot` (`app_instance_lease_slots`, `slot_0..15`) | **FENCED / PREVENTED** |
| **SC-09** | Missing partition key falls back to random UUID slot | Deterministic hash or multi-slot write across all 16 slots | **UNIFIED / PREVENTED** |
| **SC-10** | Causal barrier startup fails open if `startSession` throws | `establishCausalBarrier` throws `AmbiguousBarrierError` (strict fail-closed) | **BLOCKED / PREVENTED** |
| **SC-11** | Background reconciler leaks client sessions indefinitely | `ReconciliationScheduler` wraps runs in `try { ... } finally { session.endSession() }` | **ELIMINATED / CLEAN** |
| **SC-12** | Client-Side Operation Timeout (CSOT) treated as normal transaction abort | CSOT / `MongoOperationTimeoutError` classified as unknown commit result -> quarantine | **CONTAINED / PREVENTED** |
| **SC-13** | HTTP 503 response loses retry correlation fields | `publicationAttemptId`, `leaseId`, `idempotencyKey` hoisted to response body & headers | **PRESERVED / TRACKED** |
| **SC-14** | Live committed storage journals deleted by MongoDB TTLMonitor after 7 days | `commitInTransaction` sets `vacuumAt: null` permanently | **IMMUNE / PRESERVED** |
| **SC-15** | Prophylactic 404 deletion purges journal record immediately (`0h`) | `reconcileUploadOrCopy` passes `vacuumHours: null` for permanent retention | **IMMUNE / PRESERVED** |
| **SC-16** | Offline recovery verifier ignores missing response attachments | `recoveryVerifier.js` Stage D cross-checks `mongoData.responses` vs inventory & journals | **DETECTED & REJECTED** |
| **SC-17** | Response references attachment present in S3 but unjournaled | `recoveryVerifier.js` emits `RESPONSE_ATTACHMENT_MISSING_JOURNAL` -> `FAIL` | **DETECTED & REJECTED** |
| **SC-18** | Response references attachment absent from S3 inventory | `recoveryVerifier.js` emits `RESPONSE_ATTACHMENT_MISSING_FROM_INVENTORY` -> `FAIL` | **DETECTED & REJECTED** |
| **SC-19** | S3 CopyObject payload metadata missing from confirmed journal | `copyFile()` persists `payloadSize`, `payloadHash`, `responseId` synchronously | **RECORDED / VERIFIED** |
| **SC-20** | Partial StorageJournal commit succeeds silently | `responseController.js` asserts `matchedCount === promotedFinalKeys.length` | **ABORTED / PREVENTED** |
| **SC-21** | Prefix sweep deletes unreferenced file during active reservation | Tier 3 checks active and quarantined reservations via `$and` / `$or` | **PRESERVED / PREVENTED** |
| **SC-22** | Dual-HEAD 404 in reconciler issues unjournaled S3 deletion | `reconcileUploadOrCopy` journals deletion tombstone before dispatching delete | **JOURNALED / SAFE** |
| **SC-23** | Primary stepdown during transaction commit | WiredTiger write-conflict aborts transaction; quarantine prevents premature sweep | **CONTAINED / SAFE** |
| **SC-24** | Restore of >7-day-old backup into live replica set | `vacuumAt: null` prevents `TTLMonitor` from touching restored committed records | **IMMUNE / SAFE** |
| **SC-25** | Manifest verification keyring forgery | Keyring loaded from read-only host volume with strict detached Ed25519 signatures | **VERIFIED / SECURE** |

---

## 2. Conclusion

All 25 adversarial scenarios have been tested or structurally analyzed against the remediated codebase. Zero unmitigated false-abort, false-certification, or data-loss pathways remain.
