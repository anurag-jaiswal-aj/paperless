# Deliverable 4: `agent02_causal_barrier_safety.md`
# Agent B Report — Causal Barrier and Negative-Read Correctness (Phase 2D.1K.14.1.7.1)

**Auditor:** Agent B (Strictly READ-ONLY)  
**Subagent Conversation ID:** `2a4ec68e-aaa0-4c8a-94e6-013559a11d04`  
**Driver / ODM Verified:** `mongodb@6.20.0`, `mongoose@8.24.10` (`VERSION-VERIFIED`)  
**Verdict:** **UNSAFE / INCOMPLETE WIRING** — While `reconciliationScheduler` + `causalBarrierService` + `storageReconciliationService` implement a partially working causal barrier via `AppWorker` and `session.operationTime`, critical gaps and missing wiring remain.

---

## Executive Summary of Critical Findings & Counterexamples

1. **COUNTEREXAMPLE 1 (`prefixSweepService.js` has NO causal barrier):** `PrefixSweepService` (`server/src/services/prefixSweepService.js:289-348`) never imports or calls `causalBarrierService.establishCausalBarrier()` or `bridgeSessionToBarrier()`. Its `start()` loop (`327-333`) calls `runSweepCycle()` with no `options`, so `options.session` and `options.barrierContext?.session` in `classifyCandidate()` (`107-111`) are always `undefined` in production. All 4 negative-read DB checks (`122, 152, 161, 173`) and subsequent S3 deletions (`240`) run without any causal barrier.
2. **COUNTEREXAMPLE 2 (`startSession` failure fails open in `causalBarrierService.js:70-76`):** If `mongoose.startSession({ causalConsistency: true })` throws, `establishCausalBarrier` catches the error, logs a warning, and proceeds with `session = undefined`, returning `{ majorityAcked: true, operationTime: null, clusterTime: null, session: undefined }`. `reconciliationScheduler` (`337-360`) does not check `barrierContext.operationTime` and proceeds to negative-read and delete S3 objects without causal ordering.
3. **COUNTEREXAMPLE 3 (`bridgeSessionToBarrier` is unused in production & lacks `causalConsistency` guard):** `bridgeSessionToBarrier` (`causalBarrierService.js:31-43`) is only called in `server/src/tests/causalFence/causalBarrier.test.js:112`. Furthermore, it does not check `session.supports?.causalConsistency`: if passed a session with `causalConsistency: false`, `applySession` (`mongodb/lib/sessions.js:777`) silently ignores `session.operationTime` and omits `afterClusterTime`.
4. **FINDING (`InstanceLeaseSlot` vs `AppWorker`):** Publication transactions fence on `InstanceLeaseSlot` (`slot_0..15` in `app_instance_lease_slots`, `dbTransaction.js:364`, `instanceLeaseService.js:179`), whereas `causalBarrierService` writes to `AppWorker` (`app_workers`, `causalBarrierService.js:110`).
5. **FINDING (Session leak in `reconciliationScheduler.js:337-366`):** `establishCausalBarrier` creates an explicit `ClientSession` (`causalBarrierService.js:72`) and returns it in `barrierContext.session` (`154`), but `reconciliationScheduler.js` never calls `barrierContext.session.endSession()`. Every 30s batch leaks a `ClientSession`/`ServerSession`.
6. **FINDING (`j: true` omitted):** Neither `causalBarrierService.js:104` nor `appWorker.js` configures `j: true` in `writeConcern`.
7. **FINDING (Unguarded queries in `storageReconciliationService.js` & `prefixSweepService.js`):** `StorageJournal.exists(...)` (`storageReconciliationService.js:194, 395, 509`) and `getCheckpoint()` (`prefixSweepService.js:63`) omit `readPreference: 'primary'`, `readConcern: { level: 'majority' }`, and `session`. Direct callers of `reconcileBatch`/`reconcileRecord` are also not forced to supply a valid `barrierContext`.

---

## Mandatory 15 Questions Audit (`SOURCE-VERIFIED` / `DOCUMENTATION-VERIFIED`)

1. **Exact publication fence document?** **NO** — mutates `AppWorker` (`app_workers`), not `InstanceLeaseSlot` (`slot_0..15`).
2. **Real durable mutation?** **YES** (fresh `barrierId` UUID on `AppWorker.updateOne`), with fail-open `startSession` edge case (`lines 70-76`).
3. **Majority write concern applied?** **YES** — `writeConcern: { w: 'majority', wtimeout: 5000 }` verified through Mongoose `query.js:2121-2152` and MongoDB driver `write_concern.js:45-84`.
4. **`j: true` configured?** **NO** — omitted in `causalBarrierService.js:104` and `appWorker.js`; relies on server default `writeConcernMajorityJournalDefault: true`.
5. **Barrier operation time captured from actual command result?** **YES**, via `session.operationTime` populated by `Connection.prototype.sendCommand` -> `updateSessionFromResponse` (`mongodb/lib/cmap/connection.js:291-295`, `mongodb/lib/sessions.js:808-814`) **when `session.supports.causalConsistency === true`**.
6. **Cluster time propagated correctly?** **PARTIALLY** — populated on `barrierContext.session`; `bridgeSessionToBarrier` is unused in production.
7. **`advanceOperationTime` establishes causal relationship?** **ONLY IF `session.supports.causalConsistency === true`** (`mongodb/lib/sessions.js:777-782`); `bridgeSessionToBarrier` lacks this guard.
8. **`advanceClusterTime` semantics?** Verified (`sessions.js:172-188`, `connection.js:186-188`); gossips `$clusterTime`, while causal read ordering comes from `readConcern.afterClusterTime`.
9. **Reader sessions used consistently?** **NO** — `reconciliationScheduler` leaks `barrierContext.session`; `storageReconciliationService` omits `session` on `StorageJournal.exists` (`194, 395, 509`) and state transitions; `prefixSweepService` has **no** barrier/session at all.
10. **Queries explicitly primary-routed?** **MOSTLY YES** (`322, 476, 553`, `prefixSweepService.js:104`), omitted on `StorageJournal.exists` (`194, 395, 509`) and `getCheckpoint` (`63`).
11. **Majority read concerns applied to existence checks?** **MOSTLY YES**, omitted on `StorageJournal.exists` and `getCheckpoint` (and `sweepAbandonedReservations` in `submissionReservationManager.js:927, 1043`).
12. **Can a fresh session lose causal history?** **YES** — `prefixSweepService` has no barrier/session; direct `reconcileBatch`/`reconcileRecord` calls have no barrier; `bridgeSessionToBarrier` fails silently if `causalConsistency: false`.
13. **Can primary stepdown break ordering?** **NO** for single-session majority-acked barrier + majority reads on already-committed publications; **YES** for concurrent in-flight publications on `slot_0..15` or un-barriered `prefixSweepService`.
14. **Lost barrier acknowledgment?** `AmbiguousBarrierError` aborts `reconciliationScheduler` batch (`343-350`), except on `startSession` failure (`70-76`).
15. **Negative read after ambiguous barrier mistaken for abortion?** **YES** under `startSession` failure (`operationTime: null`), `prefixSweepService`, and direct `reconcileBatch`/`reconcileRecord` calls.
