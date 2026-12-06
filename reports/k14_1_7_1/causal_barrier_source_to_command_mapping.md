# Deliverable 11: `causal_barrier_source_to_command_mapping.md`
# Phase 2D.1K.14.1.7.1 — Deep-Dive B: Causal Barrier Source-to-Command Mapping

**Document ID:** `causal_barrier_source_to_command_mapping.md`  
**Driver / ODM Verified:** `mongodb@6.20.0`, `mongoose@8.24.10` (`VERSION-VERIFIED`)  
**Status:** **`PARTIAL / UNSAFE IN SWEEPERS` (`SOURCE-VERIFIED`)**  

---

## 1. Source-to-Command Mapping Table

| Operation | Application Source (`file:line`) | Session | Read / Write Concern | Read Preference | Causal Time (`afterClusterTime` / `$clusterTime`) |
|---|---|---|---|---|---|
| **Barrier mutation** | `causalBarrierService.js:110` (`AppWorker.updateOne`) | `mongoose.startSession({ causalConsistency: true })` (`line 72`); **fails open (`undefined`) if `startSession` throws (`70-76`)** | `writeConcern: { w: 'majority', wtimeout: 5000 }` (`line 104`); **`j: true` omitted** | `primary` (implicit for write) | Populates `session.operationTime` & `session.clusterTime` via `connection.js:293-295` -> `sessions.js:808-814` |
| **Operation-time capture** | `causalBarrierService.js:138-139` (`session?.operationTime`) | Reuses `session` from above | N/A | N/A | Captured from wire `MongoDBResponse` **only if** `session.supports.causalConsistency === true` (`sessions.js:812`) |
| **Reader session creation** | `reconciliationScheduler.js:337-360` reuses `barrierContext.session` (**never calls `endSession()` -> leak**); `prefixSweepService.js` & `sweepAbandonedReservations` create **no session** | Reused in `ReconciliationScheduler`; **None** in `PrefixSweepService` & `sweepAbandonedReservations` | N/A | N/A | **None** in `PrefixSweepService` & `sweepAbandonedReservations` |
| **Causal timestamp propagation** | `causalBarrierService.js:31-43` (`bridgeSessionToBarrier`) — **DEAD CODE IN PROD**; lacks `causalConsistency` guard | Passed session | N/A | N/A | Driver `applySession` (`sessions.js:777-782`) attaches `readConcern.afterClusterTime` **only if** `session.supports.causalConsistency && session.operationTime` |
| **Publication lookup** | `storageReconciliationService.js:332-359, 485-488`; `prefixSweepService.js:122-176`; `submissionReservationManager.js:927, 1043` | `barrierContext.session` in `ReconciliationScheduler`; **None** in `PrefixSweepService`, `sweepAbandonedReservations`, and `StorageJournal.exists` (`194, 395, 509`) | `{ level: 'majority' }` in `StorageReconciliationService` & `PrefixSweepService`; **omitted (`local`)** in `sweepAbandonedReservations` & `StorageJournal.exists` | `'primary'` in `StorageReconciliationService` & `PrefixSweepService`; **omitted** in `sweepAbandonedReservations` & `StorageJournal.exists` | `afterClusterTime` attached **only** in `ReconciliationScheduler` -> `StorageReconciliationService` (`Response.exists`, `SubmissionReservation.findOne`) |
| **Negative outcome classification** | `reconciliationScheduler.js:343-350`; `storageReconciliationService.js:388-445`; `prefixSweepService.js:184, 232-243`; `submissionReservationManager.js:1049-1096` | Same as lookup | N/A | N/A | **UNSAFE:** `AppWorker` mutation does not serialize against `InstanceLeaseSlot` (`slot_0..15`); `PrefixSweepService` & `sweepAbandonedReservations` have zero barrier; `startSession` failure fails open |
