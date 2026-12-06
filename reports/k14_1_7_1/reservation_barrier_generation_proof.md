# Deliverable 10: `reservation_barrier_generation_proof.md`
# Phase 2D.1K.14.1.7.1 — Deep-Dive A: Reservation `barrierGeneration` Proof

**Document ID:** `reservation_barrier_generation_proof.md`  
**Status:** **`FAILED` IN PRODUCTION (`COUNTEREXAMPLE`, `SOURCE-VERIFIED`)**  

---

## 1. Safety Condition Tested
> *A retried publication attempt must retain the original expected generation and must fail if the durable reservation generation changed. A retry must not silently adopt the new generation.*

---

## 2. Source-Level Inspection (`SOURCE-VERIFIED`)

1. **`SubmissionReservationManager.acquire` (`server/src/utils/submissionReservationManager.js:116, 130-136`):**
   - Initializes `barrierGeneration: 0` on insert, **but returns only `{ success: true, leaseId, fenceToken, expiresAt }`** — `barrierGeneration` is not returned to the caller.
2. **`SubmissionReservationManager.markCommitting` (`submissionReservationManager.js:442-488`):**
   - Signature: `(leaseId, fenceToken, session = null, ttlMs = SUBMISSION_LEASE_TTL_MS, expectedGeneration = null)`.
   - Only adds `query.barrierGeneration = expectedGeneration` when `expectedGeneration !== null && expectedGeneration !== undefined` (`lines 458-460`).
   - Unconditionally executes `$inc: { barrierGeneration: 1 }` (`line 468`).
3. **Production caller `responseController.js:734-738`:**
   ```js
   const isCommitting = await SubmissionReservationManager.markCommitting(
     leaseId,
     fenceToken,
     session
   );
   ```
   - `expectedGeneration` is **NOT captured** before `withRequiredTransaction` (`line 691`).
   - `expectedGeneration` is **NOT passed** to `markCommitting`.
4. **Other Reservation Transitions:**
   - `release` (`submissionReservationManager.js:605`): increments `barrierGeneration: 1` (except `upsert: true` fallback at `698-748` defaults to `0`).
   - `armAmbiguousCommitQuarantine` (`816`): increments `barrierGeneration: 1`.
   - `sweepAbandonedReservations` (`871-886`) & `formController.js:785-800`: expire to `status: 'abandoned'` **without** incrementing `barrierGeneration`.
   - `causalBarrierService.js`: **never** reads or mutates `SubmissionReservation.barrierGeneration`.

---

## 3. Exact Callback Retry Timeline (Production `submitResponse`)

1. `acquire()` creates reservation `R` with `status: 'active', barrierGeneration: 0`.
2. Transaction Attempt A enters `withRequiredTransaction` (`responseController.js:691`) without capturing `expectedGeneration`.
3. Attempt A reads `R` (`barrierGeneration: 0`) and mutates `InstanceLeaseSlot` (`slot_k`).
4. Concurrently, an external operation increments `R.barrierGeneration` (`0 -> 1`) while leaving `status: 'active', expiresAt > now`.
5. Attempt A hits a WiredTiger `WriteConflict` and aborts (`barrierGeneration` stays `1` on primary).
6. MongoDB driver (`session.withTransaction`) retries the callback (Attempt B).
7. Attempt B calls `markCommitting(leaseId, fenceToken, session)` (`expectedGeneration = null`).
8. **Result:** `markCommitting` skips the `barrierGeneration` predicate, **silently adopts `barrierGeneration: 1`**, increments it to `2`, and **Attempt B COMMITS `Response.create`**!

---

## 4. State-Transition Diagram (Actual Production Behavior)

```text
  [acquire()] ──► status: 'active', barrierGeneration: 0
                        │
        ┌───────────────┼──────────────────────────────┐
        ▼               ▼                              ▼
 [armAmbiguous]  [release()]                [markCommitting(expectedGen = NULL)]
  status:         status:                    (NO generation check in prod!)
  'committing'    'abandoned'                Adopts any G while status=='active'
  gen += 1        gen += 1                   gen += 1  ──► [finalize()] -> COMMIT
```

**Verdict:** The safety condition **FAILS** in production `responseController.js:734`. It only passes in `server/src/tests/causalFence/fenceConflict.test.js:141-147` because that unit test manually passes `0` as `expectedGeneration`.
