# Deliverable 13: `storage_journal_retention_decision.md`
# Phase 2D.1K.14.1.7.1 — Deep-Dive D: Seven-Day `StorageJournal` TTL Decision

**Document ID:** `storage_journal_retention_decision.md`  
**Explicit Decision:** **`Unsafe`** (`SOURCE-VERIFIED`, `COUNTEREXAMPLE`)  

---

## 1. Exhaustive `vacuumAt` & TTL Index Inventory (`SOURCE-VERIFIED`)

- **TTL Index (`server/src/models/storageJournal.js:195-198`):**
  `{ vacuumAt: 1 }, { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }`
- **Assignments of `vacuumAt`:**
  1. `StorageJournal.commitInTransaction` (`storageJournal.js:335`): **`now + 7 days`** on `COMMITTED` `PutObject`/`CopyObject` records.
  2. `SubmissionReservationManager.performStagingCleanup` (`submissionReservationManager.js:1376`): **`now + 7 days`** on original `CONFIRMED` staging `PutObject` records.
  3. `StorageService.deleteFile` (`StorageService.js:405`): **`now + 7 days`** on `CONFIRMED` `DeleteObject` tombstones.
  4. `StorageService.deleteFiles` (`StorageService.js:504`): **`now + 7 days`** on `CONFIRMED` `DeleteObjects` tombstones.
  5. `StorageJournal.markCompensated` (`storageJournal.js:395, 411`): **`now + 24 hours`** default, or **`now + 0 hours`** when called by `StorageReconciliationService` `COMPENSATED_404` (`storageReconciliationService.js:211`).
  6. `StorageJournal.markAbandoned` (`storageJournal.js:426, 442`): **`now + 24 hours`**.

---

## 2. Five-Layer Evidence Distinction

| Evidence Layer | Required Permanence | Actual Implementation in K.14.1.7 |
|---|---|---|
| 1. Operational journal record (`PENDING`, `DISPATCHED`, `AMBIGUOUS`) | Short-term until settled | Stored in mutable `storage_operations`; `COMPENSATED_404` expires in `0h`. |
| 2. Permanent recovery ledger event (`storage_recovery_ledger`) | **Append-only, TTL-immune** | **DOES NOT EXIST** anywhere in `server/src/models/` or `server/`. |
| 3. Object lifecycle metadata (`operationId`, `payloadHash`, `payloadSize`, `etag`, `sourceKey`) | **Lifetime of object + recovery horizon** | Stored **only** in `storage_operations` (omitted on `Response.js:32` and `null` on `CopyObject` at `responseController.js:642-648`); **expires in 7 days**. |
| 4. Deletion tombstone (`DeleteObject`, `DeleteObjects`, `COMPENSATED`, `ABANDONED`) | **Entire recovery horizon** | **Expires in 0h / 24h / 7 days** in `storage_operations`. |
| 5. Recovery-generation evidence | **Verifiable per backup generation** | `recoveryVerifier.js` checks `mongoData.storageJournals` vs `minioInventory` only; never inspects `Response` docs. |

---

## 3. Adversarial 8-Step Sequence Result

1. Object created & original `PutObject` journal inserted (`StorageService.js:137-154`).
2. `commitInTransaction` & `performStagingCleanup` arm 7-day `vacuumAt` (`storageJournal.js:335`, `submissionReservationManager.js:1376`).
3. 7 days pass -> MongoDB `TTLMonitor` deletes `StorageJournal` documents (and restoring an older >7-day backup into a live MongoDB instance immediately exposes restored `StorageJournal` docs to `TTLMonitor` deletion because `vacuumAt` is an absolute `Date`).
4. `recoveryVerifier.js` inspects restored generation:
   - **Can return `PASS` with missing provenance** if `enforceTwoWayReconciliation: false` (`recoveryVerifier.js:439, 1283`), OR if both journal and MinIO object are absent (even if `Response` still references the missing key).
   - **False-`FAIL`s healthy >7-day-old objects** when `enforceTwoWayReconciliation: true` (default) with `UNJOURNALED_OBJECT_DETECTED` (`1286-1289`).

**Decision:** **`Unsafe`**. Recommend removing `vacuumAt` expiry from `COMMITTED` records and deletion tombstones until a complete, append-only, TTL-immune `storage_recovery_ledger` is implemented and integrated into `recoveryVerifier.js`.
