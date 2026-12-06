# Deliverable 6: `agent04_storage_journal_retention_and_recovery.md`
# Agent D Report — StorageJournal Retention and Recovery Completeness Audit (Phase 2D.1K.14.1.7.1)

**Auditor:** Agent D (Strictly READ-ONLY)  
**Subagent Conversation ID:** `0bb0ceab-c74c-4b78-ab80-1ef3a933a7c4`  
**Target Change:** Seven-day `vacuumAt` TTL retention on `StorageJournal` (`storage_operations`) in K.14.1.7  
**Verdict:** **`Unsafe`**

---

## Executive Summary

The seven-day `vacuumAt` TTL on `StorageJournal` (`storage_operations`) is **`Unsafe`**. Exhaustive codebase inspection confirms that **no permanent recovery ledger (`storage_recovery_ledger` or equivalent) exists anywhere in the repository**. `StorageJournal` is the sole store of per-object cryptographic provenance (`operationId`, `payloadHash`, `payloadSize`, `etag`, `sourceKey`) and deletion tombstones (`DeleteObject`, `DeleteObjects`). Arming a 7-day TTL (`vacuumAt`) on terminal `StorageJournal` records causes MongoDB's `TTLMonitor` to permanently destroy recovery evidence after 7 days, breaking offline recovery verification, tombstone retention, late-operation reconciliation, and backup-restore safety.

---

## Mandatory 14-Question Audit (`SOURCE-VERIFIED`)

1. **Are original PUT records needed to establish object provenance?** **Yes.** `CopyObject` (`responseController.js:642-648`, `StorageService.js:260-277`) leaves `payloadSize: null` and `payloadHash: null`; `Response` (`response.js:32`) omits `payloadHash`, `operationId`, `etag`, `sourceKey`; `recoveryVerifier.js:1187-1292` relies on `StorageJournal` `COMMITTED` records (`PutObject`, `CopyObject`) and requires `sourceKey` in inventory if `CopyObject` lacks `payloadSize`/`payloadHash`.
2. **Required to reconcile late PUT completion?** **Yes** (`storageReconciliationService.js:297-318, 209-213`; `prefixSweepService.js:122-149`).
3. **Required for abandoned deletion analysis?** **Yes** (`storageReconciliationService.js:485-499`; `recoveryVerifier.js:1182-1279`).
4. **Does a permanent recovery ledger exist?** **No.** Exhaustive search across `server/src/models/` and `server/` returned zero matches for `storage_recovery_ledger` / `RecoveryLedger`.
5. **Is the ledger complete for PUT, COPY, DELETE, multipart?** **No.** No permanent ledger exists; `MultipartUpload` (`storageJournal.js:31`) has zero `StorageService` producers; `CopyObject` omits `payloadSize`/`payloadHash`.
6. **Is ledger insertion atomic with logical publication?** **No.** `commitInTransaction` (`storageJournal.js:316-342`) mutates `storage_operations` in-place and arms `vacuumAt: now + 7 days` (`335`).
7. **Can the 7-day TTL remove the only evidence of an object?** **Yes.** `idx_storage_journal_ttl_vacuum` (`storageJournal.js:195-198`, `expireAfterSeconds: 0`) deletes records armed by `commitInTransaction` (`335`), `performStagingCleanup` (`submissionReservationManager.js:1376`), `StorageService.deleteFile` (`405`), `deleteFiles` (`504`), and `COMPENSATED`/`ABANDONED` (`0h`/`24h`).
8. **Can a recovery verifier incorrectly PASS after journal expiry?** **Yes.**
   - With `enforceTwoWayReconciliation: false` (`recoveryVerifier.js:439, 1283`), empty `storageJournals: []` returns **`PASS`** with zero provenance checks.
   - With `enforceTwoWayReconciliation: true` (default), if both `PutObject` and `DeleteObject` expired (or `Response` exists with missing S3 object and expired journal), `verifyRecoverySet` returns **`PASS`** because it never inspects `mongoData.responses`.
   - Conversely, live >7-day-old objects with expired `COMMITTED` journals fail with `UNJOURNALED_OBJECT_DETECTED` (`1286-1289`).
9. **Does restoring an older backup into a live MongoDB instance expose restored journals to immediate TTL deletion?** **Yes.** `vacuumAt` is an absolute `Date`; once `TTLMonitor` is active (`quiescenceService.js:934, 1598`), restored >7-day-old journals are immediately purged.
10. **Does cleanup distinguish operational journals from permanent recovery evidence?** **No.** Both live in `storage_operations`.
11. **Are tombstones retained for the entire recovery horizon?** **No** (7 days for `DeleteObject`/`DeleteObjects`, 0–24h for `COMPENSATED`/`ABANDONED`).
12. **Can late remote operations recreate objects after journal expiry?** **Yes** (`storageReconciliationService.js:209-213`, `StorageService.js:405, 504`, `prefixSweepService.js:122-158`).
13. **Is the recovery ledger append-only and TTL-protected?** **No.**
14. **Are deletion records retained independently of object cleanup?** **No.**

---

## Adversarial Sequence Verdict

1. Object created -> Original `PutObject` journal inserted -> 7-day `vacuumAt` armed (`commitInTransaction` / `performStagingCleanup`) -> 7 days pass -> `TTLMonitor` deletes journal -> Backup restored -> `recoveryVerifier.js` inspects restored generation:
   - **Can return `PASS`** when `enforceTwoWayReconciliation: false`, or when both journal and MinIO object are absent (even if `Response` still references the missing key).
   - **False-`FAIL`s healthy >7-day-old objects** when `enforceTwoWayReconciliation: true` and the object is in MinIO without a journal.
- **Explicit Decision:** **`Unsafe`**.
