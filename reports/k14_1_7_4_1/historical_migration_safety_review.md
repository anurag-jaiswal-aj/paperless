# Phase 2D.1K.14.1.7.4.1 — Deliverable 7: Historical Migration Safety Review & Predicate Audit

**Document Identifier:** `reports/k14_1_7_4_1/historical_migration_safety_review.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Migration Plan Audit & Predicate Verification

The Operational Migration Plan proposed in K.14.1.7.4 (`reports/k14_1_7_4/operational_migration_plan.md`) targets the remediation of historical `StorageJournal` records in MongoDB.

### Target Specifications:
- **Collection:** `storage_operations` (Mongoose model `StorageJournal`)
- **Index:** `idx_storage_journal_ttl_vacuum` on `{ vacuumAt: 1 }` with `{ expireAfterSeconds: 0 }`
- **Proposed Migration Predicate:**
  ```javascript
  {
    status: 'COMMITTED',
    vacuumAt: { $ne: null }
  }
  ```

---

## 2. Proof Obligation PO-C: Completeness of the Migration Predicate

Proof Obligation PO-C asks:
> *"Does `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` alone capture the complete permanent evidence set? Prove state coverage from actual producers and recovery verifier requirements."*

### Forensic Evaluation:
1. **Committed Records:**
   - In `server/src/models/storageJournal.js:316-342`, `commitInTransaction()` transitions records referencing response attachment keys to `status: 'COMMITTED'`.
   - In `server/src/utils/recoveryVerifier.js:1308-1322`, the recovery verifier inspects all committed responses (`resp.commitStatus === 'committed'`) and requires every attachment key to have a journal entry with `status: 'COMMITTED'`.
   - Any historical committed attachment record retaining an absolute `vacuumAt: Date` will be purged by `TTLMonitor` after 7 days, causing disaster recovery verification to fail closed with `UNJOURNALED_OBJECT_DETECTED`.
   - Setting `vacuumAt: null` permanently immunizes these records against `TTLMonitor`.

2. **Ephemeral Records (Deletions, Compensations, Abandonments):**
   - Single and batch deletions (`StorageService.js:410, 509`) set `vacuumAt = now + 7 days`. These are ephemeral tombstones for objects that no longer exist in storage. Retaining them permanently is unnecessary and leads to unbounded database growth.
   - Compensations and abandonments (`storageJournal.js:411, 445`) set `vacuumAt = now + 24 hours` (or `null` if prophylactic). These are transient recovery tombstones.
   - Staging uploads (`submissionReservationManager.js:1387`) receive a 7-day TTL upon staging cleanup because the staging file has already been deleted from S3.

**Auditor Conclusion on PO-C:** The predicate `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` is **mathematically complete and correct**. It shields 100% of the live response attachment evidence required by `recoveryVerifier.js` while preserving the intended automatic pruning of ephemeral tombstones.

---

## 3. Operational Safety & Idempotence Proof

- **Idempotence:** The operation `$set: { vacuumAt: null }` applied to documents matching `vacuumAt: { $ne: null }` satisfies $f(f(\mathcal{D})) = f(\mathcal{D})$. A second execution matches 0 documents and performs 0 mutations.
- **TTLMonitor Race Mitigation:** The plan mandates either:
  1. Temporary disablement of `TTLMonitor` during migration via `db.adminCommand({ setParameter: 1, ttlMonitorEnabled: false })`, or
  2. Sorting batches by `{ vacuumAt: 1 }` so imminent expirations are processed first.
- **PROH-01 Compliance:** The migration was **NOT executed** during K.14.1.7.4 or this audit. It remains purely documentation.

**Auditor Status:** **`MIGRATION PLAN APPROVED — PRODUCTION APPLICATION BLOCKED PENDING SEPARATE AUTHORIZATION`**.
