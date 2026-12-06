# Deliverable 3: `agent01_fence_retry_safety.md`
# Agent A Report — Transactional Fencing and Retry Invalidation Audit (Phase 2D.1K.14.1.7.1)

**Auditor:** Agent A (Strictly READ-ONLY)  
**Subagent Conversation ID:** `364a2856-a95f-45c8-90ac-f18bc099c073`  
**Verdict:** **FAIL / CRITICAL GAPS FOUND** — While 16-slot `InstanceLeaseSlot` partitioning (`dbTransaction.js`) and `InstanceLease` takeover semantics (`instanceLeaseService.js`) are sound, the **K.14.1.7 `barrierGeneration` retry-invalidation fence and `causalBarrierService` reconciliation barrier are NOT wired together in production**:
1. **`causalBarrierService.establishCausalBarrier()` mutates `AppWorker` (`app_workers`), NOT `InstanceLeaseSlot` (`app_instance_lease_slots`) and NOT `SubmissionReservation` (`barrierGeneration`).** There is zero shared-document write-conflict intersection between reconciliation barriers and publication transactions.
2. **`responseController.js:734` NEVER captures or passes `expectedGeneration` to `SubmissionReservationManager.markCommitting()`.** `barrierGeneration` is only tested in synthetic unit tests (`server/src/tests/causalFence/fenceConflict.test.js`) and is completely inert in the live `submitResponse` publication path.

---

## Part 1: Answers to the 12 Mandatory Questions

### 1. Does every publication supply a deterministic, non-empty partition key?
**Answer:** **YES (`SOURCE-VERIFIED`).**  
Every production caller of `withRequiredTransaction` across `server/src/` supplies a deterministic, non-empty `partitionKey`:
- **Response publication (`submitResponse`):** `server/src/controllers/responseController.js:691,785` passes `{ partitionKey: String(req.params.formId) }`.
- **Response deletion (`deleteResponse`):** `server/src/controllers/responseController.js:2007,2094` passes `{ partitionKey: String(req.params.formId) }`.
- **Reservation lifecycle:**
  - `SubmissionReservationManager.acquire`: `server/src/utils/submissionReservationManager.js:76,137` passes `{ partitionKey: String(formId) }`.
  - `SubmissionReservationManager.renew`: `server/src/utils/submissionReservationManager.js:151,201` passes `{ partitionKey: String(formId || leaseId) }`.
- **Auth controller:** `register` (`authController.js:318,339`, `normalizedEmail`), `forgotPassword` (`968,981`, `user._id.toString()`), `resetPassword` (`1078,1104`, `resetPasswordToken`).
- **Form & Question controllers (`formController.js`):** Lines `241`, `438`, `679`, `743`, `938`, `1030`, `1150`, `1210`, `1246`, `1471`, `2426`, `2543`, `2686`, `2831`.
*(Three non-production test files—`f05F06RemediationVerification.test.js:783`, `quiescenceDisconnectDrain.test.js:412`, `standaloneFailClosed.test.js:124`—omit `partitionKey`.)*

### 2. Can any caller still bypass partition-key validation?
**Answer:** **YES, via separate helpers or non-transactional paths; NO inside `withRequiredTransaction` itself (`SOURCE-VERIFIED`).**
- `withRequiredTransaction` (`dbTransaction.js:262-302`) validates before `mongoose.startSession()` (`309`), throwing `PartitionKeyRequiredError` (HTTP 400).
- Bypass vectors outside `withRequiredTransaction`: `withOptionalTransaction` (`dbTransaction.js:391-414`), direct `mongoose.startSession()` (`instanceLeaseService.js:426,791`), and un-sessioned model writes (`submissionReservationManager.js:595, 799`).

### 3. Is the designated slot selected outside the retryable callback?
**Answer:** **YES (`SOURCE-VERIFIED`).**  
`dbTransaction.js:304-305` computes `const designatedSlotId = computeDesignatedSlotId(normalizedKey);` once in the outer scope before `mongoose.startSession()` (`309`) and `session.withTransaction` (`334`).

### 4. Does the publication transaction perform a real mutation of the exact designated slot?
**Answer:** **CONDITIONAL YES when `activeInstanceId` is set; NO when `activeInstanceId` is `null` (`SOURCE-VERIFIED`).**
- `instanceLeaseService.js:179-191` executes `InstanceLeaseSlot.updateOne({ _id: slotId, instanceId: activeInstanceId, status: ACTIVE, expiresAt: { $gt: now } }, { $set: { lastTouchAt: now }, $inc: { fenceEpoch: 1 } }, { session })`.
- **FINDING:** If `activeInstanceId` is `null` (e.g., `NODE_ENV=development` or `VITEST`/`JEST_WORKER_ID` set without calling `acquireInstanceLease`), `instanceLeaseService.js:156-163` short-circuits and returns `true` without mutating any `InstanceLeaseSlot` document.

### 5. Does the reconciliation barrier (`causalBarrierService.js`) mutate that same slot?
**Answer:** **NO — CRITICAL COUNTEREXAMPLE (`SOURCE-VERIFIED`).**
- Publication mutates `InstanceLeaseSlot` (`app_instance_lease_slots`, `_id: 'slot_0'..'slot_15'`).
- Reconciliation barrier (`causalBarrierService.establishCausalBarrier`, `causalBarrierService.js:59-181`, called by `reconciliationScheduler.js:337`) mutates **`AppWorker`** (`app_workers`, `_id: role`) at `causalBarrierService.js:83-132`.
- Zero shared document or write-conflict intersection exists between `establishCausalBarrier` and publication transactions.

### 6. Is the fence mutation in the same transaction as publication?
**Answer:** **YES for `InstanceLeaseSlot` and `markCommitting`; NO for `causalBarrierService` (`SOURCE-VERIFIED`).**

### 7. Does `barrierGeneration` actually prevent callback retry from passing?
**Answer:** **NO — CRITICAL COUNTEREXAMPLE / UNWIRED MECHANISM (`SOURCE-VERIFIED`).**
- `SubmissionReservationManager.markCommitting` (`submissionReservationManager.js:442-488`) only adds `query.barrierGeneration = expectedGeneration` when non-null (`458-460`).
- **In production `responseController.js:734-743`:**
  - `responseController.js` **does NOT capture `expectedGeneration`** outside `withRequiredTransaction` (`acquire()` at `submissionReservationManager.js:130-136` does not even return `barrierGeneration`).
  - `responseController.js` **does NOT pass `expectedGeneration`** to `markCommitting`.
  - Therefore, in production, `query.barrierGeneration` is **never** set, and `barrierGeneration` provides **zero** retry invalidation.
- **Test-only illusion:** `fenceConflict.test.js:61-67,95-101,141-147` manually passes `0` as `expectedGeneration` in synthetic tests, masking the unwired production controller.

### 8. Does the retry compare against the original expected generation?
**Answer:** **NO in production (`COUNTEREXAMPLE`, `SOURCE-VERIFIED`); YES only in synthetic test `fenceConflict.test.js`.**

### 9. Can the retry read the new generation and adopt it?
**Answer:** **YES, trivially in production (`COUNTEREXAMPLE`, `SOURCE-VERIFIED`).** Because `expectedGeneration` is `null` in `responseController.js:734-738`, `markCommitting` matches any `barrierGeneration` value as long as `status === 'active'` and `expiresAt > now`, and increments it (`$inc: { barrierGeneration: 1 }`).

### 10. Can another worker reset or overwrite the generation?
**Answer:** **NO explicit reset to `0`, EXCEPT `upsert` edge case in `release()` (`698-712`, `728-748`); however `sweepAbandonedReservations` (`871-886`) and `formController.js:785-800` expire reservations without incrementing `barrierGeneration` (`SOURCE-VERIFIED`).**

### 11. Can unrelated application operations be invalidated?
**Answer:** **Transiently via 16-slot hash collisions (retryable), permanently only on instance takeover/release (`SOURCE-VERIFIED`).**

### 12. Does instance takeover preserve correct ownership semantics?
**Answer:** **YES for takeover/release transactions (`instanceLeaseService.js:429-505, 793-871`); MINOR GAP in heartbeat slot renewal (`691-707`) running outside `InstanceLease` tx and swallowing errors (`SOURCE-VERIFIED`).**

---

## Part 2: Adversarial Timelines Summary

1. **Publication wins before barrier:** Safe (`Response.exists` majority read sees committed `Response`).
2. **Barrier wins before publication (CRITICAL GAP):** `establishCausalBarrier` writes `AppWorker` only; does not mutate `InstanceLeaseSlot` or `SubmissionReservation.barrierGeneration`. Stalled publication is blocked only if `expiresAt` elapsed, not by `barrierGeneration`.
3. **Publication receives write conflict and driver retries:** `designatedSlotId` is fixed in outer scope (`dbTransaction.js:305`); retry targets identical slot.
4. **Retry reads updated reservation generation (`COUNTEREXAMPLE`):** With `expectedGeneration === null` in `responseController.js:734`, Attempt 2 adopts the incremented `barrierGeneration` and commits.
5. **Reservation generation changes during callback execution:** Attempt 2 succeeds if `status === 'active'`, fails only if `status` changed.
6. **Two publications race on one slot:** Serialize via WiredTiger WriteConflict on `InstanceLeaseSlot`.
7. **Worker takeover updates all 16 slots:** Deposed instance fails `verifyTransactionalFence` with non-retryable `InstanceFencedError`.
8. **Lease renewal races with publication:** Retries via `session.withTransaction`; heartbeat errors logged without self-fencing.
9. **Background worker attempts publication:** Fails with `InstanceFencedError` in prod/staging; short-circuits if `activeInstanceId === null` in dev/test.
10. **Publication bypasses `withRequiredTransaction`:** No production `Response.create` bypasses it, though `withOptionalTransaction` remains exported.
