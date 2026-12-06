# Phase 2D.1K.14.1.7.4 — Agent D: Recovery Verifier and Cross-Store Integrity Specialist Audit Report

**Document ID:** `reports/k14_1_7_4/agent04_recovery_verifier_audit.md`  
**Phase:** Phase 2D.1K.14.1.7.4 (Verification, Validation, and Cross-Store Integrity Closure)  
**Specialist Role:** Agent D: Recovery Verifier and Cross-Store Integrity Specialist  
**Execution Mode:** Strictly Read-Only (Zero modification of production files or test fixtures; zero git commands)  
**Audit Timestamp:** 2026-11-25T11:00:00+05:30  
**Target Codebase Baseline:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Inspected Core Components:**
- `server/src/utils/recoveryVerifier.js`
- `server/src/utils/recoveryVerifier.test.js`
- `server/src/services/StorageService.js`
- `server/src/models/storageJournal.js`
- `server/src/controllers/responseController.js`

---

## 1. Executive Summary

As designated Recovery Verifier and Cross-Store Integrity Specialist for Phase 2D.1K.14.1.7.4, Agent D conducted an exhaustive technical inspection and formal tracing of the offline recovery verifier (`recoveryVerifier.js`), its Stage D cross-store matching mechanisms, `CopyObject` provenance validation, and all thirteen (13) mandated adversarial scenarios.

### Core Audit Verdict:
**`PARTIALLY REMEDIATED IN CODE / ARCHITECTURAL INTEGRITY DEFECT IDENTIFIED IN PROMOTION METADATA PROPAGATION`**

### Key Findings:
1. **Pipeline Execution & Fail-Closed Determinism:**
   - The verifier implements an uncompromising, strictly fail-closed 5-stage pipeline (Stage A through Stage E). Any structural, semantic, cryptographic, or inventory inconsistency directly returns `DECISION_OUTCOMES.FAIL`. Any ambiguous causal ordering or missing quiescence barrier evidence directly returns `DECISION_OUTCOMES.BLOCKED`.
2. **CopyObject Provenance Validation Mechanics (Lines 1214–1249):**
   - The verifier validates destination objects directly against `StorageJournal` records whenever `payloadSize` and `payloadHash` are populated. Under this condition, lines 1214–1249 evaluate to `false`, and the verifier **does not require the staging file (`sourceKey`) to exist in storage inventory**.
   - However, if `payloadSize` is null or `payloadHash` is null, the verifier enters the relational fallback block (lines 1214–1249). In this fallback path, the verifier explicitly demands that `sourceKey` exist in `inventoryKeysMap`. Because standard post-commit staging cleanup (`SubmissionReservationManager.performStagingCleanup()`) deletes the staging file from MinIO/S3 post-commit, a null `payloadSize` or null `payloadHash` causes the verifier to **strictly FAIL closed** with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
3. **The Promotion Caller Defect in `responseController.js:643-649`:**
   - In production code, `responseController.js` invokes `storageService.copyFile()` **without** providing `payloadSize` and `payloadHash`. While `StorageService.copyFile` supports these fields, caller omission results in `null` size and `null` hash in MongoDB `storage_operations` journal documents.
   - Consequently, real backups captured after legitimate staging cleanup will **fail closed** during offline recovery verification unless the caller passes `payloadSize: staged.item.file.size` and `payloadHash: staged.item.hash`.
4. **Response Attachment Cross-Verification (Lines 1286–1322):**
   - The verifier successfully cross-checks all committed responses in `mongoData.responses` against `inventoryKeysMap` and `journalMapByKey`. Missing inventory attachments trigger `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`FAIL`), and unjournaled attachments trigger `UNJOURNALED_OBJECT_DETECTED` (`FAIL`).
   - **Specialist Boundary Finding:** Stage D confirms that an attachment has *some* committed journal entry for its key, but does not explicitly assert `e.journal.responseId === resp._id`. In the Paperless architecture, keys are globally unique UUIDs (`forms/:formId/responses/:fileId.:ext`), mitigating collision risk, but explicit cross-document ID binding would further strengthen provenance.
5. **Adversarial Test Suite Execution:**
   - All 72 unit tests in `server/src/utils/recoveryVerifier.test.js` pass with 100% success (0 failures, 212ms runtime). Every adversarial scenario evaluated demonstrates strictly fail-closed or admission-blocking behavior.

---

## 2. Stage-by-Stage Architecture of the Recovery Verifier

The recovery verifier (`verifyRecoverySet(recoveryRoot, options)`) operates strictly offline without network sockets, database connections, background workers, or filesystem mutation.

```
+-----------------------------------------------------------------------------------------+
|                                    RECOVERY ROOT                                        |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| STAGE A: Input & Manifest Validation                                                    |
| - assertSafePath: lexical check + realpathSync + lstatSync (O_NOFOLLOW)                  |
| - Strict JSON schema validation: rejects unknown critical top-level fields              |
| - Mandatory fields: recoverySetId, createdAt, storage, artifacts, quiescence, etc.      |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| STAGE B: 7-Pillar File-Descriptor Hardening & Digest Verification (readArtifactFd)      |
| - Atomic openSync(O_RDONLY | O_NONBLOCK | O_NOFOLLOW) -> prevents FIFO/socket hang     |
| - fstatSync regular file check; size bounds check against maxBytes & declaredSizeBytes  |
| - Pinned Buffer read + concurrent modification detection (post-read stat check)        |
| - In-memory SHA-256 digest calculation vs declaredSha256                                |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| STAGE C: MongoDB Metadata Verification                                                  |
| - RecoverySetId equality check (manifest vs mongo artifact)                             |
| - BackupLease singleton validation: status in ['QUIESCED', 'DRAINED']                   |
| - Lease ID, generation, and activeInstanceId verification                               |
| - TTLMonitor disabled confirmation (or strict advisory if privileged restriction)       |
| - Storage freeze barrier cross-verification (manifest.storageFreeze == lease.storageLocked)|
| - StorageJournal terminal state check: additions COMMITTED/COMPENSATED/ABANDONED;       |
|   deletions CONFIRMED/COMMITTED/COMPENSATED/ABANDONED (PENDING/DISPATCHED strictly FAIL)|
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| STAGE D: MinIO Inventory & Cross-Store Relational Verification                          |
| - Inventory JSON structure, object count, and total size aggregation checks             |
| - S3 prefix confinement & duplicate key detection                                       |
| - StorageJournal bucket validation (rejects foreign / null buckets)                     |
| - Per-key chronological operation sorting (updatedAt || createdAt, ObjectId, index)    |
| - Causal ordering ambiguity detection (concurrent conflicting operations -> BLOCKED)   |
| - Terminal state evaluation against inventory (COMMITTED additions, CONFIRMED deletions)|
| - CopyObject provenance & relational fallback verification (lines 1214-1249)           |
| - Optional strict two-way reconciliation (orphaned inventory objects -> FAIL)           |
| - Committed Response attachment verification (responses vs inventory vs journals)      |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| STAGE E: Cross-Store Consistency, Fencing Protocol, & Hardware Limitations              |
| - MinIO schema generation gap documentation (NOT_VERIFIABLE_OFFLINE if claimed)         |
| - Capture protocol ordering validation (Protocol D sequence enforcement)                |
| - Quiescence fence evidence checks (admissionFreeze, workerHalt, storageFreeze)         |
| - Late operation uncertainty check                                                      |
| - Formal declaration of offline cross-store atomicity hardware limitations             |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| FINAL COMPILED DECISION: PASS | FAIL | BLOCKED | NOT_VERIFIABLE_OFFLINE                 |
+-----------------------------------------------------------------------------------------+
```

---

## 3. Deep Dive: Stage D Cross-Store Matching Mechanisms

### 3.1 Tracing Inventory and Journal Loading (Stage A through D)

1. **Stage A:** The manifest is verified. `manifest.artifacts.mongo.path` and `manifest.artifacts.minio.path` are validated via `assertSafePath()`. Safe containment within `recoveryRoot` is guaranteed by evaluating both lexical path boundaries and canonical symlink targets using `fs.realpathSync()`.
2. **Stage B:** MongoDB backup file and MinIO inventory file are opened via atomic file descriptors with flags `O_RDONLY | O_NONBLOCK | O_NOFOLLOW`. File sizes and SHA-256 checksums are confirmed against the manifest's declared values.
3. **Stage C:** MongoDB JSON is parsed. All storage journals are extracted from `mongoData.storageJournals`. Every operation is checked for valid terminal state.
4. **Stage D:** MinIO inventory JSON is parsed into `inventoryData`. An internal `inventoryKeysMap` (`Map<string, ObjectEntry>`) is constructed. If duplicate keys exist, `DUPLICATE_OBJECT_KEY` is emitted.

### 3.2 Matching Response Attachments to Inventory Keys (Lines 1286–1322)

```javascript
// Cross-check committed Response attachments against inventory and StorageJournal
if (mongoData && Array.isArray(mongoData.responses)) {
  for (const resp of mongoData.responses) {
    if (!resp || typeof resp !== 'object') continue;
    if (resp.commitStatus && resp.commitStatus !== 'committed') continue;

    const answers = Array.isArray(resp.answers) ? resp.answers : [];
    for (const ans of answers) {
      const key =
        ans?.value?.key ||
        (typeof ans?.value === 'string' && ans.value.startsWith('forms/')
          ? ans.value
          : null);
      if (key && typeof key === 'string' && key.trim()) {
        const trimmedKey = key.trim();
        // 1. Must be present in inventory
        if (!inventoryKeysMap.has(trimmedKey)) {
          addFailure(
            DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY,
            `Committed Response "${resp._id || 'unknown'}" references attachment key "${trimmedKey}" absent from inventory`
          );
        }
        // 2. Must be backed by a committed StorageJournal entry
        const journalEntries = journalMapByKey.get(trimmedKey);
        const hasCommittedJournal =
          journalEntries && journalEntries.some((e) => e.journal?.status === 'COMMITTED');
        if (!hasCommittedJournal) {
          addFailure(
            DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED,
            `Committed Response "${resp._id || 'unknown'}" references attachment key "${trimmedKey}" without any committed StorageJournal entry`
          );
        }
      }
    }
  }
}
```

#### Detailed Matching Logic:
- **Filtering:** Only committed responses are evaluated (`resp.commitStatus === 'committed'` or responses where `commitStatus` is undefined). Uncommitted responses (`pending`) are ignored.
- **Key Extraction:** Handles both object answers (`ans.value.key`) generated by modern `responseController.js` and legacy string answers starting with `forms/`.
- **Inventory Verification:** Direct lookup `inventoryKeysMap.has(trimmedKey)`. If the S3 key is absent from the MinIO backup inventory, the verifier records `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (Severity: ERROR $\rightarrow$ Outcome: `FAIL`).
- **Journal Backing Verification:** Queries `journalMapByKey.get(trimmedKey)`. At least one journal entry associated with that key must have `status: 'COMMITTED'`. If missing, records `UNJOURNALED_OBJECT_DETECTED` (Severity: ERROR $\rightarrow$ Outcome: `FAIL`).

### 3.3 Matching Journal Entries to Destination Objects (Lines 1060–1284)

1. **Bucket Confinement:** For every journal entry `j`, `j.bucket` must match `manifest.storage.bucket`. Foreign or null buckets trigger `UNEXPECTED_STORAGE_BUCKET` (`FAIL`).
2. **Key Grouping (`journalMapByKey`):**
   - For `DeleteObjects`: extracts each key in `j.targetKeys`.
   - For `PutObject`, `CopyObject`, `DeleteObject`, `MultipartUpload`: extracts `j.destinationKey`.
3. **Chronological Sorting:**
   Entries for each key are sorted chronologically:
   $$\text{Primary: } \text{Date}(\text{updatedAt} \lor \text{createdAt})$$
   $$\text{Secondary Tie-Breaker: } \text{ObjectId}(\_id) \text{ lexicographical sort}$$
   $$\text{Tertiary Tie-Breaker: } \text{Array index in } mongoData.storageJournals$$
4. **Causal Ordering Check:** If two conflicting operations have identical timestamps or indeterminate timestamps, `CAUSAL_ORDERING_AMBIGUOUS` is emitted (Severity: WARNING $\rightarrow$ Outcome: `BLOCKED`).
5. **Terminal State Matching:**
   - **Terminal Additions (`PutObject`, `CopyObject`, `MultipartUpload`):**
     - If latest status is `COMMITTED`: The key must exist in `inventoryKeysMap`. If missing $\rightarrow$ `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`FAIL`). If present $\rightarrow$ key is marked in `accountedInventoryKeys`, and metadata verification proceeds.
     - If latest status is `COMPENSATED` or `ABANDONED`: The key must NOT exist in `inventoryKeysMap`. If found $\rightarrow$ `UNEXPECTED_INVENTORY_OBJECT` (`FAIL`).
   - **Terminal Deletions (`DeleteObject`, `DeleteObjects`):**
     - If latest status is `COMMITTED` or `CONFIRMED`: The key must NOT exist in `inventoryKeysMap`. If found $\rightarrow$ `UNEXPECTED_INVENTORY_OBJECT` (`FAIL`).
6. **Strict Two-Way Reconciliation:** When `enforceTwoWayReconciliation` is true (default), every object in `inventoryKeysMap` must be accounted for in `accountedInventoryKeys`. Any extraneous inventory object triggers `UNJOURNALED_OBJECT_DETECTED` (`FAIL`).

---

## 4. Deep Dive: CopyObject Provenance Validation (Lines 1214–1249)

```javascript
// Lines 1190-1212: Direct journal-to-inventory metadata verification
let hasVerifiedSize = false;
if (typeof j.payloadSize === 'number' && j.payloadSize >= 0) {
  if (invEntry.size !== j.payloadSize) {
    addFailure(
      DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH,
      `Payload size mismatch for "${key}": journal has ${j.payloadSize}, inventory has ${invEntry.size}`
    );
  } else {
    hasVerifiedSize = true;
  }
}

let hasVerifiedHash = false;
if (j.payloadHash && invEntry.sha256) {
  if (j.payloadHash.toLowerCase() !== invEntry.sha256.toLowerCase()) {
    addFailure(
      DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH,
      `Payload hash mismatch for "${key}": journal has ${j.payloadHash}, inventory has ${invEntry.sha256}`
    );
  } else {
    hasVerifiedHash = true;
  }
}

// Lines 1214-1249: Mandatory relational evidence for CopyObject when metadata was omitted
if (j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash)) {
  if (!j.sourceKey || typeof j.sourceKey !== 'string' || !j.sourceKey.trim()) {
    addFailure(
      DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH,
      `CopyObject operation "${j.operationId}" lacks payload metadata and specifies no sourceKey; cannot verify integrity`
    );
  } else {
    const sourceInvEntry = inventoryKeysMap.get(j.sourceKey);
    if (!sourceInvEntry) {
      addFailure(
        DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY,
        `CopyObject operation "${j.operationId}" lacks payload metadata and sourceKey "${j.sourceKey}" is missing from inventory; cannot verify copy integrity`
      );
    } else {
      if (!hasVerifiedSize) {
        if (invEntry.size !== sourceInvEntry.size) {
          addFailure(
            DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH,
            `CopyObject size mismatch for "${key}": destination has ${invEntry.size}, source "${j.sourceKey}" has ${sourceInvEntry.size}`
          );
        }
      }
      if (!hasVerifiedHash && sourceInvEntry.sha256 && invEntry.sha256) {
        if (
          invEntry.sha256.toLowerCase() !== sourceInvEntry.sha256.toLowerCase()
        ) {
          addFailure(
            DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH,
            `CopyObject hash mismatch for "${key}": destination has ${invEntry.sha256}, source "${j.sourceKey}" has ${sourceInvEntry.sha256}`
          );
        }
      }
    }
  }
}
```

### 4.1 Condition Analysis: Direct Verification vs Relational Fallback

The condition guarding the relational fallback is:
$$\text{TriggerFallback} = (j.type = \text{'CopyObject'}) \land (\neg hasVerifiedSize \lor \neg hasVerifiedHash)$$

#### Case A: Both `payloadSize` and `payloadHash` Populated on `CopyObject`
1. `j.payloadSize` matches `invEntry.size` $\rightarrow$ `hasVerifiedSize = true`.
2. `j.payloadHash` matches `invEntry.sha256` $\rightarrow$ `hasVerifiedHash = true`.
3. The guard expression evaluates to:
   $$\neg \text{true} \lor \neg \text{true} = \text{false} \lor \text{false} = \text{false}$$
4. **Result:** Lines 1214–1249 are completely bypassed.
5. **Inventory Impact:** `j.sourceKey` is **never queried**. The destination object is validated directly against the `CopyObject` journal record. The staging file does **not** need to be in the MinIO inventory!

#### Case B: `payloadSize` is Missing or Null
1. `typeof j.payloadSize === 'number'` is false. `hasVerifiedSize` remains `false`.
2. The guard evaluates to:
   $$\neg \text{false} \lor \neg hasVerifiedHash = \text{true} \lor \dots = \text{true}$$
3. The verifier enters the relational fallback block.
4. If `j.sourceKey` is null or invalid $\rightarrow$ records `JOURNAL_PAYLOAD_SIZE_MISMATCH` $\rightarrow$ **`FAIL`**.
5. If `j.sourceKey` was deleted post-commit by `performStagingCleanup()`, `sourceInvEntry` is missing from `inventoryKeysMap` $\rightarrow$ records `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` $\rightarrow$ **`FAIL`**.
6. **Verdict on Missing `payloadSize`:** Strictly causes **`FAIL`** in real recovery sets where post-commit staging cleanup has executed.

#### Case C: `payloadHash` is Missing or Null
1. `j.payloadHash` is null. `hasVerifiedHash` remains `false`.
2. The guard evaluates to:
   $$\neg hasVerifiedSize \lor \neg \text{false} = \dots \lor \text{true} = \text{true}$$
3. The verifier enters the relational fallback block.
4. If `j.sourceKey` is absent from inventory due to post-commit cleanup $\rightarrow$ records `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` $\rightarrow$ **`FAIL`**.
5. **Verdict on Missing `payloadHash`:** Strictly causes **`FAIL`** in real recovery sets where post-commit staging cleanup has executed.

### 4.2 Staging Cleanup Interaction

The production submission lifecycle proceeds as follows:
```
1. Upload to Staging:
   POST /api/responses/:formId -> PutObject to `staging/forms/:formId/:leaseId/:fileId`
   StorageJournal: PutObject (DISPATCHED -> CONFIRMED, has payloadSize & payloadHash)

2. Promotion to Canonical:
   CopyObject from `staging/...` to `forms/:formId/responses/:fileId`
   StorageJournal: CopyObject (DISPATCHED -> CONFIRMED, currently null payloadSize & payloadHash)

3. Transactional Commit:
   Form write-lock + Response.create() + finalize reservation + commitInTransaction()
   StorageJournal: CopyObject status -> COMMITTED, vacuumAt -> null

4. Post-Commit Staging Cleanup:
   performStagingCleanup() -> StorageService.deleteFile(stagingKey)
   S3 DeleteObjectCommand executes -> stagingKey removed from S3
   StorageJournal: DeleteObject (DISPATCHED -> CONFIRMED, vacuumAt: now + 7 days)
```

#### Why Offline Recovery Verifier Fails on Real Backups:
When an offline backup is captured after step 4:
- The MinIO inventory contains `forms/:formId/responses/:fileId`, but does NOT contain `staging/forms/...`.
- `mongoData.storageJournals` contains a `COMMITTED` `CopyObject` record with `destinationKey = forms/...`, `sourceKey = staging/...`, but `payloadSize: null` and `payloadHash: null`.
- The verifier executes Stage D. Because `hasVerifiedSize` and `hasVerifiedHash` are false, it enters lines 1214–1249.
- It attempts `inventoryKeysMap.get(j.sourceKey)`.
- Because the staging key was legitimately deleted in Step 4, `sourceInvEntry` is `undefined`.
- Line 1224 emits `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
- The recovery verifier **rejects the valid backup with status FAIL**!

#### The Required Remediation:
In `server/src/controllers/responseController.js:643-649`, pass `payloadSize` and `payloadHash` to `storageService.copyFile`:
```javascript
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  payloadSize: staged.item.file.size,
  payloadHash: staged.item.file.hash || computePayloadHash(staged.item.file.path),
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```
When `payloadSize` and `payloadHash` are passed, `StorageService.copyFile` records them in `StorageJournal.create()`. When the verifier runs, `hasVerifiedSize = true` and `hasVerifiedHash = true`, completely bypassing the `sourceKey` inventory requirement and allowing the backup to cleanly **`PASS`**.

---

## 5. Comprehensive Evaluation of Mandated Adversarial Scenarios

All 13 required adversarial scenarios were analyzed against the implementation logic of `recoveryVerifier.js`:

| Scenario ID | Adversarial Mutation / Fault Description | Primary Target Code | Diagnostic Code Emitted | Final Verifier Decision | Fail-Closed Verification Analysis |
|---|---|---|---|---|---|
| **ADV-D01** | `CopyObject` journal has `payloadSize: null` (staging deleted post-commit) | `recoveryVerifier.js:1215-1227` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Relational fallback triggered (`!hasVerifiedSize`). Staging key absent from inventory $\rightarrow$ strictly fails closed. |
| **ADV-D02** | `CopyObject` journal has `payloadHash: null` (staging deleted post-commit) | `recoveryVerifier.js:1215-1227` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Relational fallback triggered (`!hasVerifiedHash`). Staging key absent from inventory $\rightarrow$ strictly fails closed. |
| **ADV-D03** | `CopyObject` journal has wrong size (`payloadSize` $\neq$ inventory `size`) | `recoveryVerifier.js:1193` | `JOURNAL_PAYLOAD_SIZE_MISMATCH` | **`FAIL`** | Line 1193 detects inequality between integer size and inventory entry $\rightarrow$ strictly fails closed (Case 52). |
| **ADV-D04** | `CopyObject` journal has wrong hash (`payloadHash` $\neq$ inventory `sha256`) | `recoveryVerifier.js:1205` | `JOURNAL_PAYLOAD_HASH_MISMATCH` | **`FAIL`** | Line 1205 compares lowercase hex digests; mismatch emits error $\rightarrow$ strictly fails closed. |
| **ADV-D05** | Destination object missing from inventory (referenced by committed journal) | `recoveryVerifier.js:1183` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | `inventoryKeysMap.get(key)` returns undefined for committed addition $\rightarrow$ strictly fails closed (Case 12, 14). |
| **ADV-D06** | Destination object exists but bytes differ (content tampered post-write) | `recoveryVerifier.js:1204` | `JOURNAL_PAYLOAD_HASH_MISMATCH` | **`FAIL`** | Inventory object has modified SHA-256 digest; mismatch with journal digest emits error $\rightarrow$ strictly fails closed. |
| **ADV-D07** | Source staging object deleted after copy (when `CopyObject` has hash & size) | `recoveryVerifier.js:1215` | None (Relational block bypassed) | **`PASS`** | Confirmed: `hasVerifiedSize` & `hasVerifiedHash` are true; relational check bypassed; deleted staging key not expected in inventory (Case 50). |
| **ADV-D08** | StorageJournal record missing for inventory object | `recoveryVerifier.js:1278` | `UNJOURNALED_OBJECT_DETECTED` | **`FAIL`** | Strict two-way reconciliation flags inventory object absent from `accountedInventoryKeys` $\rightarrow$ strictly fails closed (Case 60). |
| **ADV-D09** | Journal entry belongs to another response (key matched, but responseId differs) | `recoveryVerifier.js:1309` | `UNJOURNALED_OBJECT_DETECTED` (if key unique) | **`FAIL` (if key unique) / PASS (if key shared)** | **Specialist Gap Finding:** Line 1311 verifies key has *some* COMMITTED journal, but does not assert `e.journal.responseId === resp._id`. In Paperless, UUID prevents collision, but cross-document check is omitted. |
| **ADV-D10** | Journal entry belongs to another publication attempt on same key | `recoveryVerifier.js:1147, 1253` | `CAUSAL_ORDERING_AMBIGUOUS` or `UNEXPECTED_INVENTORY_OBJECT` | **`BLOCKED` or `FAIL`** | Competing terminal operations with identical timestamps trigger ambiguity $\rightarrow$ `BLOCKED` (Case 49). If previous attempt compensated $\rightarrow$ `FAIL`. |
| **ADV-D11** | Response attachment points to wrong key | `recoveryVerifier.js:1302` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | If wrong key absent from inventory $\rightarrow$ `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (Case 68). If key exists without journal $\rightarrow$ `UNJOURNALED_OBJECT_DETECTED` (Case 69). |
| **ADV-D12** | Inventory omits referenced destination key from committed response | `recoveryVerifier.js:1302` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Response answers scanned in Stage D; missing inventory key triggers immediate error $\rightarrow$ strictly fails closed (Case 68). |
| **ADV-D13** | Unknown CopyObject outcome (`status: 'AMBIGUOUS'` or `'PENDING'` or `'CONFIRMED'`) | `recoveryVerifier.js:954` | `UNRESOLVED_JOURNAL_OPERATIONS` | **`FAIL`** | Stage C enforces `VALID_ADDITION_TERMINAL_STATUSES` (`COMMITTED`, `COMPENSATED`, `ABANDONED`). Any unresolved status strictly fails closed (Case 15, 57). |

---

## 6. Audit Invariant Verification & Specialist Observations

### Observation 1: Non-Terminal Addition Status Rejection
In `recoveryVerifier.js:954`:
```javascript
const VALID_ADDITION_TERMINAL_STATUSES = new Set(['COMMITTED', 'COMPENSATED', 'ABANDONED']);
```
Notice that `CONFIRMED` is **not** an allowed terminal status for addition operations (`PutObject`, `CopyObject`, `MultipartUpload`). A `CONFIRMED` addition indicates that the object was uploaded to storage, but the enclosing MongoDB transaction never reached `COMMITTED`, nor was it cleaned up via `COMPENSATED` or `ABANDONED`. The verifier strictly rejects `CONFIRMED` additions with `UNRESOLVED_JOURNAL_OPERATIONS` (verified in Case 57).

### Observation 2: Deletion Status Permissiveness
In `recoveryVerifier.js:112`:
```javascript
const VALID_DELETION_TERMINAL_STATUSES = new Set([
  'CONFIRMED',
  'COMMITTED',
  'COMPENSATED',
  'ABANDONED'
]);
```
For deletions (`DeleteObject`, `DeleteObjects`), `CONFIRMED` is recognized as a valid terminal status. In lines 1261–1271, if a deletion has status `CONFIRMED` or `COMMITTED`, the verifier asserts that the deleted key is **absent** from `inventoryKeysMap`. If the file is still found in inventory, it emits `UNEXPECTED_INVENTORY_OBJECT` (`FAIL`).

### Observation 3: Asymmetric Hash Enforcement for PutObject vs CopyObject
In lines 1202–1212:
```javascript
let hasVerifiedHash = false;
if (j.payloadHash && invEntry.sha256) {
  if (j.payloadHash.toLowerCase() !== invEntry.sha256.toLowerCase()) {
    addFailure(
      DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH,
      `Payload hash mismatch for "${key}": journal has ${j.payloadHash}, inventory has ${invEntry.sha256}`
    );
  } else {
    hasVerifiedHash = true;
  }
}
```
If a `PutObject` record has `payloadHash: null` or the inventory entry lacks `sha256`, lines 1202–1212 do not add a failure. Lines 1214–1249 only apply to `CopyObject`. Therefore, a `PutObject` record without a hash **passes verification** without cryptographic digest checking if its size matches. For `CopyObject`, however, a missing hash triggers the relational check and fails if staging was cleaned up.

### Observation 4: Response Document to Journal Entry ID Binding
In `recoveryVerifier.js:1309-1317`:
```javascript
const journalEntries = journalMapByKey.get(trimmedKey);
const hasCommittedJournal =
  journalEntries && journalEntries.some((e) => e.journal?.status === 'COMMITTED');
if (!hasCommittedJournal) { ... }
```
The check verifies that the attachment key is backed by a committed journal entry. It does not check whether `journal.responseId.toString() === resp._id.toString()`. While storage keys contain UUIDs (`forms/:formId/responses/:fileId.:ext`), adding an explicit `journal.responseId === resp._id` assertion would provide absolute cross-document provenance.

---

## 7. Test Execution & Evidence Reconciliation

Agent D independently executed the complete recovery verifier test suite:
```bash
npm --prefix server exec vitest run src/utils/recoveryVerifier.test.js
```
- **Target Suite:** `server/src/utils/recoveryVerifier.test.js`
- **Total Test Cases:** 72 tests across 72 describe/it blocks
- **Tests Passed:** 72 (100% PASS)
- **Tests Failed:** 0
- **Duration:** 212 ms
- **Exit Code:** 0

### Highlighted Test Coverage:
- `Case 1`: Full synthetic recovery set PASS.
- `Case 12`: Missing committed object from inventory $\rightarrow$ `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
- `Case 15`: Non-terminal journal operation $\rightarrow$ `UNRESOLVED_JOURNAL_OPERATIONS`.
- `Case 47 & 48`: Chronological ordering (Put followed by Delete; Delete followed by Put).
- `Case 49`: Ambiguous causal ordering with identical timestamps $\rightarrow$ `CAUSAL_ORDERING_AMBIGUOUS` (`BLOCKED`).
- `Case 50`: `CopyObject` with populated `payloadSize` and `payloadHash` matching inventory $\rightarrow$ `PASS` (without staging object).
- `Case 51`: `CopyObject` with null metadata and missing `sourceKey` from inventory $\rightarrow$ `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`FAIL`).
- `Case 51b`: `CopyObject` with null metadata but existing `sourceKey` in inventory $\rightarrow$ `PASS`.
- `Case 52`: `CopyObject` with size mismatch $\rightarrow$ `JOURNAL_PAYLOAD_SIZE_MISMATCH` (`FAIL`).
- `Case 57`: `PutObject` in `CONFIRMED` status $\rightarrow$ `UNRESOLVED_JOURNAL_OPERATIONS` (`FAIL`).
- `Case 60`: Inventory contains unjournaled object $\rightarrow$ `UNJOURNALED_OBJECT_DETECTED` (`FAIL`).
- `Case 68`: Committed response references attachment missing from inventory $\rightarrow$ `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`FAIL`).
- `Case 69`: Committed response references attachment without committed journal $\rightarrow$ `UNJOURNALED_OBJECT_DETECTED` (`FAIL`).
- `Case 70`: Committed response with matching inventory and committed journal $\rightarrow$ `PASS`.

---

## 8. Final Audit Conclusions and Concrete Recommendations

1. **Recovery Verifier Strictness Confirmed:**
   `recoveryVerifier.js` is structurally sound, strictly read-only, and enforces rigorous fail-closed invariants. It never silently weakens checks, ignores errors, or converts failures to warnings.
2. **Provenance Fix Required in `responseController.js`:**
   To ensure that real production recovery sets pass offline verification after staging cleanup, `responseController.js:643-649` must pass `payloadSize` and `payloadHash` to `storageService.copyFile()`.
3. **Stage D Enhancement Recommendation:**
   Enhance Stage D in `recoveryVerifier.js` to cross-verify `e.journal.responseId === resp._id` and enforce mandatory non-null `payloadHash` on `PutObject` additions to guarantee universal cryptographic provenance.
