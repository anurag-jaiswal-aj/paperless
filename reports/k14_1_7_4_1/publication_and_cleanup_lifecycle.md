# Phase 2D.1K.14.1.7.4.1 — Deliverable 8: Publication & Staging Cleanup Lifecycle Audit

**Document Identifier:** `reports/k14_1_7_4_1/publication_and_cleanup_lifecycle.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Concurrency & Ordering Trace

The submission protocol enforces a strict sequential barrier across storage and database operations:

```
Step 1: Staging Upload (PutObject) ──> stagingKey recorded in reservation.stagedKeys
Step 2: Fence Assert ──> SubmissionReservationManager.renew()
Step 3: Promotion (CopyObject) ──> finalKey recorded in reservation.stagedKeys
Step 4: File Promotion Complete ──> SubmissionReservationManager.completeFilePromotion()
Step 5: Pre-Commit Fence ──> SubmissionReservationManager.markCommitting()
Step 6: MongoDB Transaction:
        - Insert Response document (commitStatus='committed')
        - StorageJournal.commitInTransaction(promotedFinalKeys)
        - SubmissionReservationManager.finalize()
Step 7: Post-Commit Staging Cleanup:
        - SubmissionReservationManager.performStagingCleanup()
        - Asynchronous purge of stagingKey from S3
```

---

## 2. Race Condition Analysis

### Scenario A: Staging Cleanup Runs Before Commit
Can `performStagingCleanup` execute before the MongoDB transaction commits?
- In `server/src/utils/submissionReservationManager.js:1270-1300`, `performStagingCleanup()` requires the reservation status to be `'finalized'`.
- Status `'finalized'` is set **inside the multi-document transaction** (`Step 6`).
- If the transaction aborts, rollback occurs, and status remains `'active'` or `'committing'`.
- Therefore, staging cleanup can **never execute prior to transactional commit**.

### Scenario B: Client Abort During Promotion
If client disconnects or aborts during `storageService.copyFile`:
- `uploadAbortController.abort()` cancels in-flight requests.
- The transaction is never entered.
- The reservation expires after its lease TTL (30 seconds).
- Background sweep (`storageReconciliationService.js`) compensatively purges uncommitted staging and canonical keys after the 60-second quiescence barrier.

**Auditor Confirmation:** The lifecycle exhibits safe ordering, complete crash resilience, and strict transactional barriers.
