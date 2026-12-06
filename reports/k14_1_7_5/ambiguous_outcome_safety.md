# Ambiguous Outcome Safety & Fail-Closed Protocols — Phase 2D.1K.14.1.7.5

## 1. Definition of Ambiguous Storage Outcomes

An ambiguous outcome occurs when a network timeout, socket disconnect, or gateway timeout interrupts the upload call after data has been dispatched to S3, but before the HTTP 200 response with `ETag` is received by the application.

## 2. Invariants for Ambiguous Outcomes (Proof Obligation PO-07)

1. **No False Success:**
   - The completion of a local stream (`end` or `finish` event) **does not prove** that remote S3 storage committed the object.
   - Metadata is committed to `StorageJournal` as `CONFIRMED` **only** after `s3Provider.uploadFile()` promise successfully resolves with remote acknowledgment.
2. **Quarantine Enforcement:**
   - If `s3Provider.uploadFile()` throws a `TimeoutError`, `NetworkError`, or connection drop:
     - The `StorageJournal` record is updated to `status: 'AMBIGUOUS'` with `quarantinedUntil: new Date(Date.now() + 40000)`.
     - The metadata is **not** returned to the controller as confirmed provenance.
     - Destructive cleanup is disarmed: the key is quarantined to prevent write-skew or race conditions.
3. **Reconciliation Convergence:**
   - Autonomous background reconcilers (`StorageReconciliationService`) inspect ambiguous journal entries after the quarantine window expires.
   - Reconcilers verify whether the object exists remotely via dual-head probes and check whether an associated `Response` or `SubmissionReservation` committed.
   - If unreferenced, the orphan is safely purged and journal status transitioned to `COMPENSATED`.
