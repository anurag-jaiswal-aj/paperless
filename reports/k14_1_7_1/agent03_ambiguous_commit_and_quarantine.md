# Deliverable 5: `agent03_ambiguous_commit_and_quarantine.md`
# Agent C Report — Ambiguous Commit, Quarantine, and Reservation Safety Audit (Phase 2D.1K.14.1.7.1)

**Auditor:** Agent C (Strictly READ-ONLY)  
**Subagent Conversation ID:** `f88f7639-5cd8-4c62-ab76-9cd5e1a5e9fb`  
**Verdict:** **PARTIAL / CRITICAL GAPS FOUND** — While `isUnknownTransactionCommitResult` -> `armAmbiguousCommitQuarantine` -> HTTP `503` prevents immediate `release()` for recognized commit errors, 6 real gaps remain.

---

## Executive Summary of 6 Real Gaps (`SOURCE-VERIFIED`)

1. **GAP-1 (Misclassification of `timeoutMS` CSOT errors as confirmed aborts):** `withRequiredTransaction` sets `timeoutMS: 10000` (`server/src/utils/dbTransaction.js:327`), which can cause `MongoOperationTimeoutError` during `commitTransaction` or retries. `isUnknownTransactionCommitResult` (`dbTransaction.js:32-81`) does **not** check `MongoOperationTimeoutError` (nor `ECONNABORTED`), causing `responseController.js:848-859` to misclassify it as a confirmed abort and call `SubmissionReservationManager.release()`.
2. **GAP-2 (`sweepAbandonedReservations` Part 1 ignores `quarantinedUntil`):** `SubmissionReservationManager.sweepAbandonedReservations` (`submissionReservationManager.js:850-886`) transitions `active`/`committing` reservations with `expiresAt <= staleCutoff` to `abandoned` and decrements `Form.activeSubmissions` **without checking `quarantinedUntil`**.
3. **GAP-3 (`PrefixSweepService` Tier 3 & `StorageReconciliationService` Tier 2 ignore `quarantinedUntil` on `abandoned` reservations):** Both `prefixSweepService.js:161-168` and `storageReconciliationService.js:351-359` only protect `status: { $in: ['active', 'committing'] }` with `expiresAt > now`, ignoring `abandoned` reservations actively quarantined (`quarantinedUntil > now`).
4. **GAP-4 (`StorageReconciliationService` loses evidence after `COMPENSATED`):** `reconcileUploadOrCopy` (`storageReconciliationService.js:186-217`) marks `StorageJournal` `COMPENSATED` with `vacuumHours: 0` (immediate TTL) on 404 after quarantine expiry, and `reconcileBatch` (`562-571`) excludes `COMPENSATED`. Staging-only reservations (`submissionReservationManager.js:1207`) are deleted without a tombstone.
5. **GAP-5 (Orphaned reservation sweep ignores `quarantinedUntil`):** `formController.js:2165-2269` deletes reservations for missing forms without checking `quarantinedUntil`.
6. **GAP-6 (HTTP 503 lacks a server-assigned retry identity when client omits `Idempotency-Key`):** `responseController.js:837-844` does not echo `idempotencyKey` or return `publicationAttemptId` / `leaseId`.

---

## Mandatory 14 Questions Summary

1. **Recognizes `UnknownTransactionCommitResult`?** **YES** (`dbTransaction.js:32-46, 71`).
2. **Handles socket errors and write concern timeouts?** **PARTIAL** — handles `MongoNetworkTimeoutError`, `MongoWriteConcernError`, code `64`, `ECONNRESET`/`ETIMEDOUT`/`EPIPE`/`ESOCKETTIMEDOUT`, but misses `MongoOperationTimeoutError` and `ECONNABORTED`.
3. **Can ambiguous error be misclassified as confirmed abort?** **YES** (`MongoOperationTimeoutError` falls through to `release()` at `responseController.js:848-860`).
4. **Quarantine persisted durably?** **YES** (`armAmbiguousCommitQuarantine`, `submissionReservationManager.js:793-823`).
5. **Process crash before quarantine recorded (Timeline C1)?** **YES** — leaves `active` with `quarantinedUntil: null`; on expiry `sweepAbandonedReservations` cleans `stagedKeys` immediately before arming 40s quarantine on `promotedKeys`, or deletes staging-only reservations (`1207`).
6. **Quarantine persistence failure (Timeline C2)?** `responseController.js:824-835` logs and returns 503 without calling `release()`, but `quarantinedUntil` and `expiresAt` remain unset/unextended.
7. **Failed quarantine CAS permits cleanup?** **NO** in `responseController.js:822` (`hasSubmissionReservation = false` set before call).
8. **Concurrent cleanup worker observes quarantine?** **GAP** — `sweepAbandonedReservations` Part 1 (`850-886`), `PrefixSweepService` Tier 3, `StorageReconciliationService` Tier 2, and `formController.js:2165-2269` do not check `quarantinedUntil` consistently.
9. **Quarantine expiry authorizes deletion (Timeline C3)?** **NO** for canonical keys (checks `Response.exists`), **BUT** `Response.exists` in `sweepAbandonedReservations:927, 1043` lacks `readPreference: 'primary'` and `readConcern: 'majority'`.
10. **Late remote PUT after quarantine expiry (Timeline C4)?** **YES** — `tombstone` handles `promotedKeys` (`1140-1162`), but `COMPENSATED_404` (`vacuumHours: 0`) and staging-only reservations (`1207`) lose evidence.
11. **Reconciler retains evidence for late completion?** **PARTIAL** (`tombstone` for `promotedKeys`; none for `COMPENSATED_404` or staging-only reservations).
12. **Reservation released while publication unknown?** **YES** if `MongoOperationTimeoutError` triggers `release()`, or if `sweepAbandonedReservations` Part 1 transitions expired `committing` reservations.
13. **Repeated quarantine without corruption?** **YES** (`armAmbiguousCommitQuarantine` CAS on `active`/`committing`).
14. **HTTP 503 preserves stable retry identity?** **PARTIAL** — relies solely on client-supplied `Idempotency-Key`.
