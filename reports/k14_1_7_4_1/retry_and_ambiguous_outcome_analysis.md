# Phase 2D.1K.14.1.7.4.1 — Deliverable 9: Retry & Ambiguous Outcome Analysis

**Document Identifier:** `reports/k14_1_7_4_1/retry_and_ambiguous_outcome_analysis.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Ambiguous Remote Operation Handling

In distributed storage, network timeouts, connection resets, and client aborts can leave the remote state of an operation unknown.

### Audit of `StorageService.js:284-312` (CopyObject):
```javascript
let s3Result;
try {
  s3Result = await s3Provider.copyFile(sourceKey, destinationKey, {
    ...options,
    returnMetadata: true
  });
} catch (err) {
  if (shouldJournal) {
    const quarantineMs = options.quarantineMs || 40000;
    try {
      await StorageJournal.updateOne(
        { operationId },
        {
          $set: {
            status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
            quarantinedUntil: new Date(Date.now() + quarantineMs),
            errorDetails: `${err.name || 'Error'}: ${err.message}`
          }
        }
      );
    } catch (journalErr) {
      logger.error('storage.journal_copy_ambiguous_failed', { ... });
    }
  }
  throw err;
}
```

### Guarantees Verified:
1. **Never Assumes Non-Write:** S3 network timeouts are never treated as proof that the object was not created. The operation transitions to `AMBIGUOUS` with a 40-second cooling-off quarantine.
2. **Reconciliation Barrier:** While `quarantinedUntil` is active, neither cold storage sweep nor orphan compensation is permitted to mutate the object (`storageReconciliationService.js:365-372`).
3. **MatchedCount Enforcement:** On successful copy, `StorageJournal.updateOne` verifies `matchedCount !== 0`. If the operation record is missing or stolen by a rogue actor, an error is thrown, failing closed.

---

## 2. Idempotency Retries & Stale Publication Prevention

1. **Submission Reservation Generation:**
   `SubmissionReservation.barrierGeneration` monotonically increments on each attempt.
2. **Pre-Commit OCC Check:**
   `SubmissionReservationManager.markCommitting()` verifies that `expectedGeneration` matches the database generation. A stale retry whose generation has been superseded fails immediately with HTTP 409 (`conflictErr`).
3. **Stable Identity Binding:**
   `publicationAttemptId` (UUID v4) and `responseId` (ObjectId) remain bound to the publication attempt, preventing cross-attempt metadata corruption.

**Auditor Confirmation:** Ambiguous outcomes and concurrent retries are handled safely without destructive side effects or data loss.
