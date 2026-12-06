# Deliverable 3: `k14_1_7_1_findings_reassessment.md`
# Phase 2D.1K.14.1.7.3 — Reassessment of K.14.1.7.1 Critical Findings

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:33:00+05:30  

---

## 1. Summary of Prior Audit Rejection

In Phase 2D.1K.14.1.7.1, the independent implementation closure audit rejected K.14.1.7 with the verdict:
**`REJECTED — CRITICAL FALSE-ABORT OR DATA-LOSS PATH PROVEN`**

Five critical findings were proven:

1. **Finding 1 (Unwired Reservation Generation):** `responseController.js:734` called `markCommitting` without passing `expectedGeneration`. Transaction retries could adopt a newer generation or pass fence validation after another worker incremented the generation.
2. **Finding 2 (Divergent Fence Target):** Publication transactions fenced on `InstanceLeaseSlot` (`app_instance_lease_slots`, `slot_0..15`), whereas the causal barrier in `causalBarrierService.js` mutated `AppWorker` (`app_workers`). Because they mutated completely different collections, no WiredTiger write conflict occurred.
3. **Finding 3 (CSOT Misclassification & Unprotected Sweeper):** CSOT (`timeoutMS: 10000`) threw `MongoOperationTimeoutError`, which was not detected by `isUnknownTransactionCommitResult` and was misclassified as an abort. `sweepAbandonedReservations` Part 1 ignored `quarantinedUntil` and deleted actively quarantined reservations.
4. **Finding 4 (Seven-Day TTL Storage Provenance Destruction):** `StorageJournal.commitInTransaction()` set `vacuumAt = now + 7 days`. MongoDB's background `TTLMonitor` deleted `COMMITTED` records after 7 days, destroying provenance for live user submissions. `COMPENSATED_404` was deleted immediately (`0h`).
5. **Finding 5 (Recovery Verifier Response Blindspot):** `recoveryVerifier.js` Stage D never inspected `mongoData.responses`. A corrupt backup with missing attachments and missing journals could return `PASS`.

---

## 2. K.14.1.7.2 Claimed Remediations vs Initial Audit Assessment

| Finding ID | K.14.1.7.1 Rejected State | K.14.1.7.2 Claimed Fix | Initial Independent Audit Verification |
|---|---|---|---|
| **F-01** | `markCommitting` omitted `expectedGeneration`; `barrierGeneration` not acquired | `acquire()` returns `barrierGeneration`; `responseController.js` passes `expectedGeneration` to `markCommitting`. `sweepAbandonedReservations` increments generation. | **SOURCE-VERIFIED:** `responseController.js:621, 747` and `submissionReservationManager.js:283, 755, 876`. |
| **F-02** | Barrier wrote to `AppWorker`, transaction wrote to `InstanceLeaseSlot` | `establishCausalBarrier()` mutates designated `InstanceLeaseSlot` document with `w: 'majority', j: true`. `startSession` fails closed. | **SOURCE-VERIFIED:** `causalBarrierService.js:107-130`. Shared document conflict established. |
| **F-03** | CSOT missed; `quarantinedUntil` ignored by reservation sweep | `isUnknownTransactionCommitResult` matches `MongoOperationTimeoutError`. `sweepAbandonedReservations`, form deletion, and prefix sweep enforce `quarantinedUntil`. | **SOURCE-VERIFIED:** `dbTransaction.js:52-58`, `submissionReservationManager.js:862, 876`, `formController.js:2165`. |
| **F-04** | 7-day TTL purged live `StorageJournal` records; 0h purged 404 tombstones | `commitInTransaction` sets `vacuumAt: null`. `markCompensated` supports `vacuumHours: null`. Prophylactic 404 sets `vacuumHours: null`. | **SOURCE-VERIFIED:** `storageJournal.js:338, 400`, `storageReconciliationService.js:214`. |
| **F-05** | `recoveryVerifier.js` ignored `mongoData.responses` in Stage D | Stage D cross-checks every `mongoData.responses` attachment against `inventoryKeysMap` and `journalMapByKey`. Emits `FAIL` on missing files or journals. | **SOURCE-VERIFIED:** `recoveryVerifier.js:1270-1310`. Cases 68, 69, 70 passing. |

The detailed domain audits and cross-agent challenge matrix will independently verify whether any subtle loophole, race condition, or remaining defect exists in these remediations.
