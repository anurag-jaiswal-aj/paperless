# Deliverable 12: `ambiguous_commit_quarantine_race_matrix.md`
# Phase 2D.1K.14.1.7.1 — Deep-Dive C: Ambiguous Commit & Quarantine Race Matrix

**Document ID:** `ambiguous_commit_quarantine_race_matrix.md`  
**Status:** **`GAPS FOUND` (`SOURCE-VERIFIED`)**  

---

## 1. Summary of Catch/Finally & Sweeper Controls

- `responseController.js:814-845`: Calls `isUnknownTransactionCommitResult(uploadOrDbError)` (`dbTransaction.js:32-81`). When `true`, sets `hasSubmissionReservation = false` (`line 822`), calls `armAmbiguousCommitQuarantine` (`line 825`), swallows any quarantine persistence error (`line 830`), and returns `HTTP 503` (`Retry-After: 2`).
- **Critical Classification Gap:** `withRequiredTransaction` sets `timeoutMS: 10000` (`dbTransaction.js:327`), which can throw `MongoOperationTimeoutError`. `isUnknownTransactionCommitResult` does **not** match `MongoOperationTimeoutError` (or `ECONNABORTED`), causing `responseController.js:848-860` to misclassify it as a confirmed abort and call `SubmissionReservationManager.release()`.

---

## 2. Mandatory Race Timelines (C1–C4)

| Timeline | Ordered Event Sequence | Code Locations | Safety Outcome & Concrete Gap |
|---|---|---|---|
| **C1: Process crash** | 1. `commitTransaction` dispatched.<br>2. ACK lost.<br>3. Process crashes before `armAmbiguousCommitQuarantine`.<br>4. `sweepAbandonedReservations` runs. | `responseController.js:691-825`; `submissionReservationManager.js:850-1208` | **PARTIAL GAP:** If tx committed, `finalized` protects canonical keys. If tx aborted, `stagedKeys` are deleted immediately; if `promotedKeys.length === 0`, reservation is deleted (`line 1207`) with zero tombstone. |
| **C2: Quarantine write failure** | 1. Commit outcome unknown (`isUnknownTransactionCommitResult === true`).<br>2. `armAmbiguousCommitQuarantine` fails (e.g., DB outage).<br>3. `responseController.js:830` swallows error & returns 503.<br>4. Cleanup worker runs. | `responseController.js:822-844`; `submissionReservationManager.js:850-1098` | **GAP:** `release()` is skipped immediately, **but** `quarantinedUntil` and `expiresAt` remain unset/unextended (`30s`). After `30s + graceMs`, `sweepAbandonedReservations` sweeps it; if tx had committed, `Response.exists` (`line 1043`) runs **without** `primary`/`majority` read concern. |
| **C3: Expiry without resolution** | 1. `armAmbiguousCommitQuarantine` sets `quarantinedUntil: +40s`, `expiresAt: +50s`.<br>2. Quarantine expires without client retry.<br>3. `sweepAbandonedReservations` runs. | `submissionReservationManager.js:793-823, 850-886, 910-1098` | **GAP:** Part 1 (`850-886`) ignores `quarantinedUntil`; Part 2 (`1043`) checks `Response.exists` **without `readPreference: 'primary'` or `readConcern: 'majority'`**, enabling stale secondary reads to delete live canonical `promotedKeys` (`line 1096`). |
| **C4: Late remote PUT** | 1. Remote `PutObject`/`CopyObject` dispatched.<br>2. Client disconnects.<br>3. 40s quarantine begins & expires.<br>4. Late remote PUT completes in S3.<br>5. Cleanup / prefix sweep runs. | `storageReconciliationService.js:165-218, 562-571`; `submissionReservationManager.js:1140-1208`; `prefixSweepService.js` | **GAP:** `promotedKeys` retain `tombstone` (`1140-1162`), **but** `StorageReconciliationService` (`211`) marks `COMPENSATED_404` with `vacuumHours: 0` (immediate TTL) and stops polling `COMPENSATED` (`563-571`), and `PrefixSweepService` is not wired into production startup. A 40s delay is not proof of remote termination. |
