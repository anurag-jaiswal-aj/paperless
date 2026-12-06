# Phase 2D.1K.14.1.7.4 — Deliverable 9: Staging Cleanup & Publication Lifecycle

**Document Identifier:** `reports/k14_1_7_4/staging_cleanup_and_publication_lifecycle.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Lifecycle Overview

The Paperless publication protocol enforces strict isolation between temporary upload artifacts and canonical response attachments.

```
       [ Client Upload ]
               │
               ▼
   1. Staging Upload (PUT_OBJECT)
      - Destination: staging/forms/:formId/:leaseId/:fileId.:ext
      - Journal: PUT_OBJECT, DISPATCHED -> CONFIRMED
      - Metadata: payloadSize = bytes, payloadHash = sha256(bytes)
               │
               ▼
   2. Canonical Promotion (COPY_OBJECT)
      - Source: staging/forms/:formId/:leaseId/:fileId.:ext
      - Destination: forms/:formId/responses/:fileId.:ext
      - Journal: COPY_OBJECT, DISPATCHED -> CONFIRMED
      - Metadata: payloadSize = bytes, payloadHash = sha256(bytes) [REMEDIATED]
               │
               ▼
   3. Transactional Commit (MongoDB)
      - Response document written with commitStatus = 'committed'
      - StorageJournal records updated: status = 'COMMITTED', vacuumAt = null
      - Reservation marked 'finalized'
               │
               ▼
   4. Staging Cleanup (DELETE_OBJECT / S3 Purge)
      - SubmissionReservationManager.performStagingCleanup()
      - Deletes staging/forms/:formId/:leaseId/:fileId.:ext from S3
      - Arms 7-day TTL on staging PUT_OBJECT journal record
      - Canonical object in forms/:formId/responses/ remains permanent
```

---

## 2. Resolving the Staging Cleanup vs. Recovery Verifier Paradox

Prior to Phase 2D.1K.14.1.7.4, an architectural paradox existed:

1. `SubmissionReservationManager.performStagingCleanup()` successfully deleted the staging file from S3 to prevent disk bloat.
2. But `responseController.js` had omitted `payloadSize` and `payloadHash` on `CopyObject`.
3. Consequently, `recoveryVerifier.js:1214-1249` required the deleted staging file to exist in S3 inventory to prove copy integrity.
4. Because the staging file was deleted, `recoveryVerifier.js` rejected valid backups with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.

### Remediation Mechanics:
With `payloadSize` and `payloadHash` populated on `CopyObject` during promotion:
- Lines 1202–1212 of `recoveryVerifier.js` verify the canonical destination object directly against `j.payloadSize` and `j.payloadHash`.
- Both `hasVerifiedSize` and `hasVerifiedHash` evaluate to `true`.
- The relational fallback guard `if (j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash))` evaluates to **`false`**.
- The verifier **never looks for the deleted staging key in inventory**.
- Legitimate staging cleanup proceeds safely, and disaster recovery audits return **`PASS`**.
