# Deliverable 8: `cross_agent_challenge.md`
# Phase 2D.1K.14.1.7.1 — Cross-Agent Challenge Record

**Document ID:** `cross_agent_challenge.md`  
**Phase:** 2D.1K.14.1.7.1 (Independent Implementation Closure & Recovery Safety Audit)  
**Status:** COMPLETE — ALL 5 CHALLENGES EXECUTED & INSPECTED  

---

## 1. Agent A -> Agent B (Transactional Fencing vs. Causal Barrier)
- **Challenge:** Even if `startSession` fail-open, `j: true`, and session leaks are fixed, can an `AppWorker`-based causal barrier prove an in-flight publication on `InstanceLeaseSlot` (`slot_0..15`) has aborted?
- **Agent A Conclusion (`SOURCE-VERIFIED`):** **NO.** `withRequiredTransaction` mutates `InstanceLeaseSlot` (`slot_0..15`), `Form`, `SubmissionReservation`, `Response`, and `StorageJournal`, never `AppWorker`. A `w: 'majority'` write to `app_workers` creates zero WiredTiger conflict against `app_instance_lease_slots` or `submissionreservations`. A stalled publication started at `T1 < T_barrier` can commit at `T2 > T_barrier` even after negative-read S3 deletion, because `responseController.js:734` omits `expectedGeneration`.

## 2. Agent B -> Agent C (Causal Barrier vs. Unknown-Commit Quarantine)
- **Challenge:** Does Agent C's Timeline C3 ("Verified Safe for canonical keys with `Response` check") hold when `sweepAbandonedReservations` checks `Response.exists` after 40s/50s quarantine expiry?
- **Agent B Conclusion (`SOURCE-VERIFIED`):** **NO.** Both `Response.exists` calls in `sweepAbandonedReservations` (`submissionReservationManager.js:927-931, 1043-1047`) omit `readPreference: 'primary'`, `readConcern: { level: 'majority' }`, and any causal session/`afterClusterTime`. A stale secondary read returns `null`, causing irreversible deletion of live canonical S3 objects (`line 1096`). A 40s wall-clock delay is a heuristic, not a causal barrier or remote S3 completion proof.

## 3. Agent C -> Agent D (Ambiguous Commit & Quarantine vs. Journal Retention)
- **Challenge:** Does Agent D capture immediate `0h`/`24h` TTL destruction on ambiguous/aborted records, and would a permanent recovery ledger alone solve late remote `PutObject`/`CopyObject`?
- **Agent C Conclusion (`SOURCE-VERIFIED`):** `COMPENSATED_404` (`storageReconciliationService.js:211`) sets `vacuumHours: 0` (immediate ~60s TTL deletion), and staging-only reservations (`submissionReservationManager.js:1207`) are deleted immediately with `0s` retention. A permanent recovery ledger alone records *committed* expectations and **cannot** catch late uncommitted zombie S3 objects; it must be paired with durable operational tombstones (`vacuumAt: null`) and periodic re-sweep.

## 4. Agent D -> Agent A (Journal Completeness vs. Fence & Retry Semantics)
- **Challenge:** Even if `expectedGeneration` were wired in `responseController.js:734`, do `InstanceLeaseSlot` and `SubmissionReservation` fencing guarantee `StorageJournal` completeness and atomicity?
- **Agent D Conclusion (`SOURCE-VERIFIED`):** **NO.** Pre-transaction `StorageJournal` records (`StorageService.js:153, 279`) are marked `CONFIRMED` with `vacuumAt: null` outside any transaction; if `markCommitting` aborts a stale retry, those `CONFIRMED` records are orphaned (ignored by `reconcileBatch`, protected by `PrefixSweepService`, and blocking `quiescenceService` backup drain). Furthermore, `responseController.js:777` never checks `commitInTransaction` `matchedCount`, while `StorageService.js:330` swallows `CONFIRMED` update errors—allowing `Response` to commit without a `COMMITTED` journal.

## 5. Agent E -> Consolidated Conclusion
- **Challenge:** Which final status is strictly justified, and are any findings merely theoretical?
- **Agent E Conclusion (`SOURCE-VERIFIED`):** **`BLOCKED`** (or **`REJECTED`** where active false-abort/data-loss paths are proven). None of the critical findings are theoretical: `responseController.js:734` literally omits `expectedGeneration`, `bridgeSessionToBarrier` has zero production callers, `isUnknownTransactionCommitResult` misses `MongoOperationTimeoutError` despite `timeoutMS: 10000`, `sweepAbandonedReservations` reads `Response.exists` without primary/majority, and `StorageJournal.commitInTransaction` arms a 7-day TTL on `COMMITTED` records without any permanent recovery ledger.
