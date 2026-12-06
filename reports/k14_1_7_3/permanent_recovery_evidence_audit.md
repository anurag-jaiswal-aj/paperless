# Deliverable 9: `permanent_recovery_evidence_audit.md`
# Domain 4: Permanent Recovery Evidence & Provenance Ledger Assessment

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:45:00+05:30  
**Auditor:** Agent D (StorageJournal Retention and Recovery Completeness Auditor — Strictly Read-Only)  
**Audit Status:** Complete & Verified  

---

## 1. Architectural Mandate: What "Permanent Recovery Evidence" Requires

For an offline recovery verification system to be sound, tamper-evident, and crash-convergent, the evidence architecture must satisfy four fundamental distributed invariants:
1. **Cryptographic Provenance:** Every object in storage referenced by a committed database entity must be bound to an immutable cryptographic digest (SHA-256) and exact byte length recorded at ingestion time.
2. **Permanent Immutability:** Provenance records must never expire or be deleted by automated background maintenance (e.g., MongoDB `TTLMonitor`) while the referenced entity exists.
3. **Audit Tombstone Permanence:** Storage deletions, reconciliations, and compensations must leave durable tombstones to prove that an absent object was legitimately removed rather than lost.
4. **Decoupled Architecture:** Ephemeral operational state (locks, in-flight leases, retry counters) should not be conflated with the permanent recovery ledger, nor share a single TTL index that risks sweeping permanent records.

---

## 2. Assessment of Current Implementation

### A. Is There a Separate Permanent Recovery Ledger?
- **No.** An exhaustive audit of the codebase confirms that **no dedicated permanent recovery ledger collection (e.g., `storage_recovery_ledger`) exists**.
- Both ephemeral operational states (`PENDING`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING`) and terminal permanent states (`COMMITTED`, `COMPENSATED`, `ABANDONED`) coexist in the single MongoDB collection `storage_operations`.

### B. Has the 7-Day TTL Been Remediated for Committed Records?
- **Yes, for newly committed records:** In `server/src/models/storageJournal.js:316-342`, `commitInTransaction()` sets:
  ```javascript
  $set: {
    status: STORAGE_JOURNAL_STATUS.COMMITTED,
    responseId: responseId || null,
    vacuumAt, // default parameter vacuumAt = null
    updatedAt: now
  }
  ```
  Because BSON Null does not trigger MongoDB's `TTLMonitor` (`expireAfterSeconds: 0`), new `COMMITTED` records remain in `storage_operations` indefinitely.
- **No, for historical database records:** Existing documents created prior to K.14.1.7.2 have absolute timestamps stored in `vacuumAt`. MongoDB's `TTLMonitor` will purge them when their timer expires unless an out-of-band database migration is executed.

### C. Are Deletion and Compensation Tombstones Permanent?
- **Prophylactic 404 Compensations:** Permanent. `storageReconciliationService.js:221` explicitly passes `{ vacuumHours: null }`, leaving `vacuumAt: null`.
- **Zombie Blob Compensations:** **Ephemeral (24 hours).** `storageReconciliationService.js:444` calls `markCompensated()` without specifying `vacuumHours`, falling back to the 24-hour default.
- **Abandoned Deletions / Collisions:** **Ephemeral (24 hours).** `storageReconciliationService.js:320, 499` calls `markAbandoned()`, which sets `vacuumAt: now + 24 hours`.
- **Confirmed Deletions (`DeleteObject` / `DeleteObjects`):** **Ephemeral (7 days).** `StorageService.js:410, 509` arms `vacuumAt: now + 7 days`.
- **Staging Cleanup Records:** **Ephemeral (7 days).** `submissionReservationManager.js:1387` updates original `PUT_OBJECT` staging records to `vacuumAt: now + 7 days`.

### D. Does CopyObject Preserve Cryptographic Provenance?
- **No.** In `responseController.js:643-649`, the call to `storageService.copyFile()` omits `payloadSize` and `payloadHash`.
- As a result, the `COMMITTED` `CopyObject` journal record has `payloadSize: null` and `payloadHash: null`.
- While S3 server-side copy replicates user metadata (`x-amz-meta-payload-hash`), the database ledger itself does not record this hash.
- This creates an offline verification failure in `recoveryVerifier.js:1214-1249` when the staging key (`sourceKey`) has been purged from the inventory.

---

## 3. Evaluation Across the Five Evidence Layers

| Layer | Evidence Artifact | Required Retention | Implemented Retention | Audit Finding |
|---|---|---|---|---|
| **Layer 1: Operational Journal** | In-flight records (`PENDING`, `DISPATCHED`, `RECONCILING`, `AMBIGUOUS`) | Short-term until settled | Settled via CAS transitions or reconciler | **FUNCTIONAL** |
| **Layer 2: Permanent Ledger** | `storage_operations` (`status: COMMITTED`) | Permanent (Lifetime of form response) | `vacuumAt: null` (for new records) | **PARTIAL** (Vulnerable to historical un-migrated dates) |
| **Layer 3: Cryptographic Provenance** | `payloadHash`, `payloadSize`, `etag`, `sourceKey` | Permanent | `PUT_OBJECT`: populated. `COPY_OBJECT`: **`null`** | **DEFECT** (Missing in `COPY_OBJECT` promotion) |
| **Layer 4: Deletion Tombstones** | `status: CONFIRMED` (`DeleteObject`, `DeleteObjects`), `COMPENSATED`, `ABANDONED` | Long-term forensic horizon (>= backup retention) | 24 Hours to 7 Days | **DEFECT** (Prematurely purged by TTL) |
| **Layer 5: Offline Verifier Cross-Check** | `recoveryVerifier.js` Stage D | Fails closed on any inconsistency | Enforces Response -> Inventory -> Journal cross-checks | **FAIL-CLOSED** (Fails on real recovery sets due to Layer 3 defect) |

---

## 4. Root Cause of Offline Verifier Failure on Real Backups

Consider the end-to-end user submission and backup cycle:
1. **User Uploads File:** Staged at `staging/...`. `PUT_OBJECT` journal created with SHA-256 `payloadHash` and `payloadSize`.
2. **User Submits Form:** `copyFile()` copies `staging/...` to `forms/...`. `CopyObject` journal created with `payloadHash: null` and `payloadSize: null`.
3. **Transaction Commits:** `commitInTransaction()` sets `CopyObject` record to `COMMITTED`, `vacuumAt: null`.
4. **Staging Cleanup Runs:** `performStagingCleanup()` deletes `staging/...` from S3 and arms 7-day TTL on `PUT_OBJECT`.
5. **Backup Captured:** A backup is taken 1 hour later. MinIO inventory lists `forms/.../fileId`, but `staging/...` is absent (already deleted).
6. **Recovery Verifier Evaluates Backup:**
   - Verifier inspects `COMMITTED` `CopyObject` journal record.
   - Observes `payloadSize: null` and `payloadHash: null`.
   - Executes lines 1214-1249 of `recoveryVerifier.js`: checks whether `sourceKey` (`staging/...`) is present in the MinIO inventory.
   - `sourceKey` is **not** in inventory (it was cleaned up in step 4).
   - Verifier emits: `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`CopyObject operation lacks payload metadata and sourceKey is missing from inventory`).
   - Verifier **rejects the backup with `FAIL`**!

---

## 5. Audit Verdict & Required Remediation

The current evidence system is **NOT genuinely complete or permanent**.

### Required Code Remediations:
1. **Pass Provenance to `copyFile`:** In `responseController.js:643`, pass `payloadSize: staged.item.file.size` and `payloadHash` (cached from staging upload or query) into `storageService.copyFile()`.
2. **Prevent Tombstone TTL Purge:** In `StorageService.js:410, 509`, set `vacuumAt: null` (or extend to an explicit compliance horizon such as 90+ days) instead of 7 days.
3. **Fix Zombie Compensation TTL:** In `storageReconciliationService.js:444`, explicitly pass `{ vacuumHours: null }` to `markCompensated()`.
4. **Deploy Database Migration:** Execute an operational script on live MongoDB clusters to unset `vacuumAt` on all existing `COMMITTED` records.
