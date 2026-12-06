# Phase 2D.1K.14.1.7.4 — Deliverable 6: Historical Record Risk Assessment & Exposure Analysis

**Document Identifier:** `reports/k14_1_7_4/historical_record_risk_assessment.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Executive Risk Summary

Prior to Phase 2D.1K.14.1.7.2, `StorageJournal.commitInTransaction()` assigned a 7-day TTL (`vacuumAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)`) to all committed storage records.

While application code was updated in K.14.1.7.2 to default `vacuumAt: null` on new commits, **code changes have zero retroactive effect on documents already persisted in MongoDB**.

Historical records created under K.14.1.7 or earlier retain their original absolute `vacuumAt: Date` values in the live database.

---

## 2. Catastrophic Downstream Impact of Historical Record Purging

If an operator deploys K.14.1.7.2 without running the operational migration, MongoDB's `TTLMonitor` will continue deleting historical committed journal records as their 7-day timestamp elapses.

### Downstream Disaster Sequence:
```
Historical Response submitted on Day 0 (vacuumAt set to Day 7)
           │
           ▼
Day 7: TTLMonitor deletes StorageJournal record for canonical response attachment
       (S3 object forms/:formId/responses/:fileId.pdf remains in bucket)
           │
           ▼
Disaster occurs -> Backup captured and fed to recoveryVerifier.js
           │
           ▼
recoveryVerifier.js Stage D (Lines 1308–1317):
  - Iterates over all committed responses in MongoDB backup
  - Finds attachment key forms/:formId/responses/:fileId.pdf
  - Queries journalMapByKey.get(attachmentKey)
  - JOURNAL ENTRY MISSING! (Purged by TTLMonitor)
           │
           ▼
FATAL REJECTION: recoveryVerifier returns DECISION_OUTCOMES.FAIL
Diagnostic Code: UNJOURNALED_OBJECT_DETECTED
"Committed response references attachment key '...' which lacks a COMMITTED StorageJournal record"
```

The disaster recovery verification **strictly fails closed**, rendering the entire backup uncertifiable and preventing automated disaster restoration.

---

## 3. Vulnerable Document Predicate

The exact universe of vulnerable documents in MongoDB is defined by:
```javascript
{
  status: 'COMMITTED',
  vacuumAt: { $ne: null }
}
```

Every document matching this predicate is at imminent risk of permanent deletion by MongoDB's background TTL thread.

---

## 4. Remediation Obligation

Executing the idempotent operational migration (`reports/k14_1_7_4/operational_migration_plan.md`) is mandatory for all production deployments upgrading to Phase K.14.1.7.2+.
