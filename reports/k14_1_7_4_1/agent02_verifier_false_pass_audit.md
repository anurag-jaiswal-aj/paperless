# Phase 2D.1K.14.1.7.4.1 — Agent B: Recovery Verifier False-PASS Red Team Audit Report

**Document ID:** `reports/k14_1_7_4_1/agent02_verifier_false_pass_audit.md`  
**Phase:** Phase 2D.1K.14.1.7.4.1 (Independent Red Team & Recovery Verifier False-PASS Audit)  
**Specialist Role:** Agent B: Recovery Verifier False-PASS Red Team Auditor  
**Execution Constraints:** Strictly Read-Only (Zero modification of production files, test files, configs, reports, or databases; zero git commands)  
**Audit Timestamp:** 2026-11-25T11:08:00+05:30  
**Target Codebase Baseline:** `server/src/utils/recoveryVerifier.js`, `server/src/utils/recoveryVerifier.test.js`, `server/src/models/storageJournal.js`, `server/src/controllers/responseController.js`, `server/src/services/StorageService.js`  

---

## 1. Executive Summary & Forensic Verdict

### 1.1 Red Team Mission Scope
As designated Red Team Auditor Agent B for Phase 2D.1K.14.1.7.4.1, an exhaustive, adversarial code audit and formal proof trace was conducted on `recoveryVerifier.js` and its offline validation guarantees. The primary focus of this audit is the detection of **False-PASS vulnerability surfaces**: scenarios where corrupted, incomplete, cross-tenant, forged, or unverified recovery artifacts could produce a false positive `DECISION_OUTCOMES.PASS` result.

### 1.2 Core Red Team Verdict
**`CONDITIONAL VERDICT: STRUCTURALLY RIGID BUT CONTAINS 4 CRITICAL FALSE-PASS SURFACES IN OFFLINE METADATA PROVENANCE & BYTE VERIFICATION`**

While `recoveryVerifier.js` enforces a robust 5-stage pipeline with strict fail-closed handling for manifest schema violations, path traversals, lease discrepancies, and checksum corruptions of the recovery artifacts themselves, forensic analysis reveals **critical blind spots where the verifier produces an unwarranted `PASS`**:
1. **Silent PASS on Missing PutObject Metadata:** If a `PutObject` storage journal record has `payloadSize: null` or `payloadHash: null`, the verifier silently bypasses size and hash checks without recording a failure.
2. **Zero Destination Byte-Level Verification:** The verifier inspects only `inventory.json`. It never reads or verifies the actual destination bytes residing in MinIO/S3. If an inventory record contains a matching hash but the underlying physical object is corrupt or truncated, the verifier returns `PASS`.
3. **Response Attachment Cross-Check Ignores Response Binding:** The verifier checks that a response attachment key exists in `inventory.json` and has *some* committed storage journal, but **completely ignores `journal.responseId` and publication attempt correlation**. A journal entry from an unrelated response or abandoned lease will falsely satisfy the attachment check.
4. **Relational Fallback Bypass on CopyObject:** When `payloadSize` and `payloadHash` are populated in a `CopyObject` journal record and match `inventory.json`, lines 1214–1249 are bypassed. The verifier never asserts that the `sourceKey` (staging object) existed, allowing forged or unverified promotion records to pass without relational lineage.

---

## 2. In-Depth Inspection of Core Components & Call Graphs

### 2.1 Component Interaction Overview

```mermaid
flowchart TD
    subgraph Offline Recovery Set [Offline Recovery Artifacts on Disk]
        M[manifest.json]
        MB[mongo/backup.json]
        MI[minio/inventory.json]
    end

    subgraph Verifier [recoveryVerifier.js Pipeline]
        SA[Stage A: Manifest & Path Validation]
        SB[Stage B: 7-Pillar FD Hardening & Digest Check]
        SC[Stage C: MongoDB Metadata & Lease Checks]
        SD[Stage D: MinIO Inventory & Journal Reconciliation]
        SE[Stage E: Cross-Store & Quiescence Checks]
        DEC{compileDecision}
    end

    subgraph Production Code [Runtime Services & Models]
        RC[responseController.js]
        SS[StorageService.js]
        SJ[storageJournal.js]
    end

    M --> SA
    SA --> SB
    MB --> SB
    MI --> SB
    SB --> SC
    SC --> SD
    SD --> SE
    SE --> DEC

    RC -.->|creates records in| SJ
    SS -.->|updates status in| SJ
```

### 2.2 Stage D Execution Trace & Matching Mechanics
Stage D (`server/src/utils/recoveryVerifier.js:984–1329`) performs the cross-store reconciliation between MongoDB `storageJournals` and MinIO `inventory.json`.

1. **Inventory Indexing (Lines 997–1058):**
   - Parses `inventory.json` into `inventoryKeysMap = Map<string, ObjectEntry>`.
   - Validates that every entry has non-empty string `key` and safe non-negative integer `size`.
   - Enforces uniqueness via `inventoryKeysMap.has(entry.key)` (`DUPLICATE_OBJECT_KEY`).
   - Sums observed bytes and compares against `manifest.artifacts.minio.totalSizeBytes` (`INVENTORY_SIZE_MISMATCH`).
   - Verifies entry count against `manifest.artifacts.minio.objectCount` (`INVENTORY_COUNT_MISMATCH`).
   - Checks prefix confinement against `manifest.storage.prefix` (`UNEXPECTED_INVENTORY_OBJECT`).

2. **StorageJournal Grouping & Chronological Sorting (Lines 1060–1144):**
   - Extracts all journals from `mongoData.storageJournals`.
   - Rejects operations referencing foreign or invalid buckets against `manifest.storage.bucket` (`UNEXPECTED_STORAGE_BUCKET`).
   - Maps operations to target keys in `journalMapByKey = Map<string, Array<{ journal, index }>>`.
   - For each key, sorts entries chronologically by:
     1. Authoritative timestamp: `journal.updatedAt || journal.createdAt`
     2. Tie-breaker 1: MongoDB `_id` lexical comparison (`a.journal._id.localeCompare(b.journal._id)`)
     3. Tie-breaker 2: Array index (`a.index - b.index`).

3. **Causal Ordering Ambiguity Gate (Lines 1146–1172):**
   - Evaluates adjacent operations for the same key. If two distinct operations have identical timestamps (`timeCurr === timeNext`) and conflicting states (different types, hashes, or sizes), emits warning `CAUSAL_ORDERING_AMBIGUOUS`, which routes to `DECISION_OUTCOMES.BLOCKED`.

4. **Terminal Addition & Relational Lineage Gate (Lines 1174–1259):**
   - Selects the *latest* chronological operation `j` for the key.
   - For addition operations (`PutObject`, `CopyObject`, `MultipartUpload`) in `COMMITTED` status:
     - Asserts presence in `inventoryKeysMap` (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`).
     - Evaluates `hasVerifiedSize` and `hasVerifiedHash`.
     - Executes lines 1214–1249 (Relational Fallback Guard) if `j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash)`.

5. **Two-Way Reconciliation (Lines 1274–1284):**
   - If `enforceTwoWayReconciliation === true`, iterates all keys in `inventoryKeysMap`. Any key not in `accountedInventoryKeys` triggers `UNJOURNALED_OBJECT_DETECTED` (`FAIL`).

6. **Response Attachment Cross-Check (Lines 1286–1322):**
   - Iterates `mongoData.responses`.
   - Filters for `resp.commitStatus === 'committed'` (or missing commitStatus).
   - Extracts keys from `resp.answers`.
   - Verifies that key is present in `inventoryKeysMap`.
   - Verifies that key has at least one journal in `COMMITTED` status in `journalMapByKey`.

---

## 3. Detailed Forensic Findings on Verifier Logic & Bypass Conditions

### 3.1 Exact Conditions for `hasVerifiedSize` and `hasVerifiedHash`
In `recoveryVerifier.js:1190–1212`:
```javascript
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
```

#### Forensic Analysis:
1. **Condition for `hasVerifiedSize = true`:**
   - `typeof j.payloadSize === 'number'` AND `j.payloadSize >= 0` AND `invEntry.size === j.payloadSize`.
   - If `j.payloadSize` is `null`, `undefined`, a string, or negative, `hasVerifiedSize` remains `false`.
2. **Condition for `hasVerifiedHash = true`:**
   - `j.payloadHash` is truthy AND `invEntry.sha256` is truthy AND `j.payloadHash.toLowerCase() === invEntry.sha256.toLowerCase()`.
   - If `j.payloadHash` is `null`/`undefined`, OR if `invEntry.sha256` is missing, `hasVerifiedHash` remains `false`.
3. **The False-PASS Vulnerability on `PutObject`:**
   - In `PutObject`, lines 1214–1249 are **never entered** because `j.type === 'PutObject'`.
   - If `j.payloadSize` is `null` and `j.payloadHash` is `null`:
     - Neither `addFailure` call executes.
     - `hasVerifiedSize` and `hasVerifiedHash` remain `false`.
     - **The verifier adds ZERO errors and proceeds to declare `PASS`!**
   - **Verdict:** Missing size or hash in a `PutObject` journal record does **NOT** fail closed. It passes silently.

---

### 3.2 Relational Fallback Guard (Lines 1214–1249) Bypass Analysis

```javascript
// Mandatory relational evidence for CopyObject when metadata was omitted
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

#### Bypass Determination:
1. **When is the guard bypassed?**
   - The guard is evaluated only when `!hasVerifiedSize || !hasVerifiedHash`.
   - Therefore, the relational fallback guard is **completely bypassed** whenever:
     - `hasVerifiedSize === true` (journal `payloadSize` matches inventory `size`), AND
     - `hasVerifiedHash === true` (journal `payloadHash` matches inventory `sha256`).
   - When bypassed, the verifier **does not require `j.sourceKey` to exist in `inventoryKeysMap`** or even to be defined.
2. **Consequence of Bypass:**
   - Under normal post-commit staging cleanup (`SubmissionReservationManager.performStagingCleanup()`), the staging file (`sourceKey`) is deleted from MinIO post-commit.
   - If `responseController.js` populates `payloadSize` and `payloadHash` during `copyFile` (as remediated in K.14.1.7.4), the verifier bypasses lines 1214–1249 and successfully produces `PASS` without requiring the deleted staging file to remain in inventory.
3. **Flaw Inside the Fallback Path (Line 1237):**
   - If `!hasVerifiedHash` is true, line 1237 evaluates:
     `if (!hasVerifiedHash && sourceInvEntry.sha256 && invEntry.sha256)`
   - If `invEntry` or `sourceInvEntry` does **not** have a `sha256` property (common in standard MinIO inventories), line 1237 evaluates to `false`.
   - **No failure is added!** The verifier passes `CopyObject` without verifying byte hashes between source and destination.

---

### 3.3 Inventory Hash Authenticity & Physical Byte Disconnect

#### Question: Does the verifier independently establish that destination bytes match the recorded hash, or does it trust inventory hashes?
- **Forensic Truth:** The verifier **completely trusts inventory hashes**.
- In Stage B, the verifier reads `minio/inventory.json` from disk and verifies that the file descriptor buffer matches `manifest.artifacts.minio.sha256`.
- In Stage D, the verifier reads the pre-computed JSON fields (`entry.sha256` and `entry.size`) from `inventory.json`.
- **The verifier NEVER opens, reads, or streams the destination object files.** The physical objects in the MinIO data bucket are not inspected.
- If an inventory file records:
  ```json
  { "key": "forms/1/doc.pdf", "size": 1024, "sha256": "abcdef..." }
  ```
  and `storageJournals` records the same size and hash, the verifier outputs `PASS`. If the actual object on disk or S3 contains corrupted random noise or zero bytes, the offline verifier **cannot detect the corruption**.

#### Question: Does inventory contain trustworthy byte-level hashes or only object metadata/ETags?
- Standard S3 / MinIO inventory reports (`ListObjectsV2` or S3 Inventory) provide `Key`, `Size`, `LastModified`, and `ETag`.
- MinIO ETags for single-part uploads without SSE-KMS correspond to MD5 digests, **not SHA-256**.
- MinIO ETags for multipart uploads are composed of part hashes plus part counts (`MD5(part_md5s)-N`), which are neither MD5 nor SHA-256 of the whole file.
- The `sha256` field in `inventory.json` is **synthetic**: it must be generated by an auxiliary offline indexing worker or custom capture script.
- If the inventory generator simply copies the `payloadHash` from MongoDB into `inventory.json` rather than hashing the raw storage blocks, the verifier performs a **tautological check** (comparing Mongo metadata against an inventory derived from that same metadata).

---

### 3.4 Cross-Tenant & Response Attachment Provability

#### Question: Does the verifier check Response ID and Attempt ID?
- **Forensic Finding:** **NO.**
- Lines 1286–1322 inspect `mongoData.responses`:
  ```javascript
  const journalEntries = journalMapByKey.get(trimmedKey);
  const hasCommittedJournal =
    journalEntries && journalEntries.some((e) => e.journal?.status === 'COMMITTED');
  if (!hasCommittedJournal) { ... }
  ```
- The verifier validates:
  1. `trimmedKey` exists in `inventoryKeysMap`.
  2. `journalMapByKey.get(trimmedKey)` contains an entry with `journal.status === 'COMMITTED'`.
- **The verifier does NOT check:**
  - `journal.responseId === resp._id`
  - `journal.formId === resp.formId`
  - `journal.reservationLeaseId === resp.reservationLeaseId`
  - `resp.publicationAttemptId`
- **Vulnerability Scenario (Cross-Tenant/Cross-Response Collision):**
  - Suppose Response A references key `forms/tenant-1/doc.pdf`.
  - Suppose a buggy transaction or malicious actor creates a journal entry for that key with `responseId: "tenant-2-response"` and `status: "COMMITTED"`.
  - The verifier evaluates Response A: it finds that key in inventory and finds a COMMITTED journal entry for that key.
  - **The check passes with 0 errors!** The verifier fails to detect that the storage journal was created for an entirely different response or tenant.

---

### 3.5 Missing and Malformed Metadata Failure Paths

#### Missing Metadata:
- **Manifest:** Mandatory top-level fields fail closed with `MISSING_MANDATORY_FIELD`.
- **MongoDB BackupLease:** Missing singleton fails closed with `MALFORMED_MONGO_BACKUP`.
- **MongoDB storageJournals:** Missing array fails closed with `MALFORMED_MONGO_BACKUP`.
- **MongoDB responses:** **MISSING `responses` DOES NOT FAIL CLOSED!** If `mongoData.responses` is missing or undefined, lines 1287 `if (mongoData && Array.isArray(mongoData.responses))` silently evaluates to false. Stage D completes with `passed: true` and produces a **False PASS**.
- **StorageJournal `payloadSize` (PutObject):** Fails open (produces `PASS`).
- **StorageJournal `payloadHash` (PutObject):** Fails open (produces `PASS`).
- **Inventory `sha256`:** Fails open (produces `PASS`).

#### Malformed Metadata:
- **Manifest invalid JSON:** Fails closed with `INVALID_MANIFEST_JSON`.
- **Inventory invalid JSON:** Fails closed with `MALFORMED_INVENTORY`.
- **Inventory entry with negative/float size:** Fails closed with `INVALID_OBJECT_ENTRY` (Line 1023).
- **StorageJournal with string `payloadSize`:** Fails open for `PutObject` because `typeof j.payloadSize === 'number'` is false; size verification is skipped and produces `PASS`.
- **StorageJournal with numeric `payloadHash`:** Fails closed with `MALFORMED_MONGO_BACKUP` via uncaught exception handler (`j.payloadHash.toLowerCase is not a function`).

---

## 4. Comprehensive Inspection of Decision Paths

`recoveryVerifier.js:1426–1481` defines `compileDecision()`:

| Decision Outcome | Preconditions & Logic Path | Diagnostic Codes Triggering Outcome |
| :--- | :--- | :--- |
| **`FAIL`** | `details.errors.length > 0` OR (`!allStagesPassed` without format/generation limitations) | `ROOT_NOT_FOUND`, `ROOT_NOT_DIRECTORY`, `MISSING_MANIFEST`, `INVALID_MANIFEST_JSON`, `UNSUPPORTED_SCHEMA_VERSION`, `UNKNOWN_CRITICAL_MANIFEST_FIELD`, `MISSING_MANDATORY_FIELD`, `INVALID_FIELD_TYPE`, `PATH_TRAVERSAL_DETECTED`, `SYMLINK_ESCAPE_DETECTED`, `INPUT_SIZE_EXCEEDED`, `MISSING_ARTIFACT_FILE`, `UNREADABLE_ARTIFACT`, `ARTIFACT_SIZE_MISMATCH`, `CHECKSUM_MISMATCH`, `MALFORMED_MONGO_BACKUP`, `LEASE_STATUS_NOT_QUIESCED`, `LEASE_ID_MISMATCH`, `LEASE_GENERATION_MISMATCH`, `ACTIVE_INSTANCE_DETECTED`, `TTL_MONITOR_NOT_DISABLED`, `STORAGE_FREEZE_BARRIER_UNVERIFIED`, `UNRESOLVED_JOURNAL_OPERATIONS`, `MALFORMED_INVENTORY`, `DUPLICATE_OBJECT_KEY`, `INVALID_OBJECT_ENTRY`, `INVENTORY_COUNT_MISMATCH`, `INVENTORY_SIZE_MISMATCH`, `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`, `JOURNAL_PAYLOAD_SIZE_MISMATCH`, `JOURNAL_PAYLOAD_HASH_MISMATCH`, `UNEXPECTED_INVENTORY_OBJECT`, `UNJOURNALED_OBJECT_DETECTED`, `UNEXPECTED_STORAGE_BUCKET`, `MISMATCHED_RECOVERY_SET_ID` |
| **`BLOCKED`** | `details.errors.length === 0` AND `details.warnings.length > 0` | `CAUSAL_ORDERING_AMBIGUOUS`, `TIMESTAMP_ONLY_ORDERING_INSUFFICIENT`, `INVALID_CAPTURE_ORDER`, `MISSING_ADMISSION_FREEZE_EVIDENCE`, `MISSING_WORKER_HALT_EVIDENCE`, `MISSING_STORAGE_FREEZE_EVIDENCE`, `LATE_OPERATION_UNCERTAINTY` |
| **`NOT_VERIFIABLE_OFFLINE`** | `details.errors.length === 0` AND `details.warnings.length === 0` AND (`UNSUPPORTED_MONGO_FORMAT` OR `CROSS_STORE_GENERATION_UNVERIFIABLE`) | `UNSUPPORTED_MONGO_FORMAT`, `CROSS_STORE_GENERATION_UNVERIFIABLE` |
| **`PASS`** | `details.errors.length === 0` AND `details.warnings.length === 0` AND all mandatory stages passed (`s.passed === true`) | None (Limitations such as `OFFLINE_LIMITATION_CROSS_STORE_ATOMICITY` and `TTL_MONITOR_UNSUPPRESSED_ADVISORY` are advisory and do not prevent PASS) |

---

## 5. Critical Proof Obligation PO-B: What the Verifier Can and Cannot Prove

Proof Obligation PO-B requires establishing the theoretical and architectural boundary between what can be proven from offline recovery artifacts versus what is unverifiable.

```
+----------------------------------------------------------------------------------------------------+
|                                    PROVABILITY SPECTRUM (PO-B)                                     |
+----------------------------------------------------------------------------------------------------+
| [CAN PROVE]                                                                                        |
| 1. Manifest self-consistency and safe filesystem sandboxing (no traversal, no symlink escapes).    |
| 2. File-descriptor integrity and SHA-256 match of recovery container files.                       |
| 3. Quiesced lease status in MongoDB backup and activeInstanceId matching manifest declaration.     |
| 4. Journal terminal state validity (additions COMMITTED/COMPENSATED; deletions CONFIRMED).         |
| 5. Internal referential consistency: journal keys == inventory keys == response attachment keys.   |
| 6. Inventory object count and total size aggregation matching manifest declarations.              |
+----------------------------------------------------------------------------------------------------+
| [CANNOT PROVE / UNVERIFIABLE OFFLINE]                                                              |
| 1. Physical byte integrity of MinIO objects (only inventory metadata is checked).                  |
| 2. Simultaneous cross-store hardware capture (MongoDB snapshot vs MinIO inventory time skew).       |
| 3. MinIO lease epoch adherence (MinIO S3 API does not record backup lease generations).           |
| 4. Cryptographic authenticity of recovery set (manifest.json is unsigned).                         |
| 5. Response-to-journal ID correlation (e.journal.responseId === resp._id is never checked).        |
| 6. Staging-to-destination copy provenance when metadata is omitted and staging file is pruned.    |
+----------------------------------------------------------------------------------------------------+
```

### The 5 Dimensions of PO-B:

#### 1. Metadata Consistency
- **Can Prove:** That the declared `recoverySetId`, `leaseId`, `objectCount`, and `totalSizeBytes` match across `manifest.json`, `backup.json`, and `inventory.json`.
- **Cannot Prove:** That the metadata was not fabricated by an attacker with access to the backup directory.

#### 2. Byte-Level Integrity
- **Can Prove:** That `backup.json` and `inventory.json` have not suffered bit-rot relative to the SHA-256 digests declared in `manifest.json`.
- **Cannot Prove:** That destination object payloads in MinIO/S3 match their recorded SHA-256 hashes. Object payloads are not present in the recovery set.

#### 3. Cross-Store Referential Consistency
- **Can Prove:** That every object key referenced in a committed response answers array is present in `inventory.json` and has a corresponding committed record in `storage_operations`.
- **Cannot Prove:** That the storage journal record was created by that specific response attempt, or that the file content was generated by that specific submission.

#### 4. Recovery-Point Completeness
- **Can Prove:** That all objects in the declared storage prefix are accounted for by committed journals (when `enforceTwoWayReconciliation = true`).
- **Cannot Prove:** That mutations were not committed in MinIO after the MongoDB backup was taken if the capture order or freeze barriers were breached.

#### 5. Artifact Authenticity
- **Can Prove:** Internal digest consistency between the manifest and its child files.
- **Cannot Prove:** Origin authenticity. There is no asymmetric cryptographic signature (e.g. Ed25519) on `manifest.json`.

---

## 6. Evaluation of All 17 Required Adversarial Scenarios

The following matrix provides forensic evaluation of the 17 mandated adversarial cases:

| Scenario # | Adversarial Trigger Description | Code Path Followed | Outcome Decision | Diagnostic Code Emitted | Red Team Evaluation / False-PASS Risk |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Case 1** | **Null size:** Journal record has `payloadSize: null` | Lines 1191–1200 (`PutObject` skips; `CopyObject` enters line 1215) | **PASS** (for PutObject) / **FAIL** (for CopyObject if source missing) | None (PutObject) / `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | ⚠️ **FALSE-PASS VULNERABILITY**: `PutObject` silently passes with null size. |
| **Case 2** | **Null hash:** Journal record has `payloadHash: null` | Lines 1202–1212 (`PutObject` skips; `CopyObject` enters line 1215) | **PASS** (for PutObject) / **FAIL** (for CopyObject if source missing) | None (PutObject) / `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | ⚠️ **FALSE-PASS VULNERABILITY**: `PutObject` silently passes with null hash. |
| **Case 3** | **Wrong size:** Journal `payloadSize: 1000`, Inventory `size: 2000` | Line 1192: `invEntry.size !== j.payloadSize` | **FAIL** | `JOURNAL_PAYLOAD_SIZE_MISMATCH` | ✅ **FAILS CLOSED**: Mismatched numeric size is detected. |
| **Case 4** | **Wrong hash:** Journal `payloadHash: "aaa"`, Inventory `sha256: "bbb"` | Line 1204: `j.payloadHash.toLowerCase() !== invEntry.sha256.toLowerCase()` | **FAIL** | `JOURNAL_PAYLOAD_HASH_MISMATCH` | ✅ **FAILS CLOSED**: Mismatched hash string is detected. |
| **Case 5** | **Correct journal metadata but wrong destination bytes:** Corrupted physical object in MinIO | Verifier reads only `inventory.json`; destination bytes are not inspected | **PASS** | None | ⚠️ **FALSE-PASS VULNERABILITY**: Verifier cannot detect corrupted physical bytes. |
| **Case 6** | **Missing destination object:** Committed journal key absent from inventory | Line 1182: `!invEntry` | **FAIL** | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | ✅ **FAILS CLOSED**: Missing destination object triggers failure. |
| **Case 7** | **Missing journal:** Inventory object has no journal entry | Lines 1276–1283 (`enforceTwoWayReconciliation = true`) | **FAIL** (if true) / **PASS** (if false) | `UNJOURNALED_OBJECT_DETECTED` | ⚠️ **CONDITIONAL FALSE-PASS**: Setting `enforceTwoWayReconciliation: false` silently skips unjournaled objects. |
| **Case 8** | **Journal belongs to another response:** Key matches, but `journal.responseId != resp._id` | Lines 1309–1317 (only checks `e.journal?.status === 'COMMITTED'`) | **PASS** | None | ⚠️ **FALSE-PASS VULNERABILITY**: Response ID is ignored; cross-tenant journal satisfies check. |
| **Case 9** | **Journal belongs to another publication attempt:** Key matches from prior failed attempt | Lines 1309–1317 (ignores attempt ID) | **PASS** | None | ⚠️ **FALSE-PASS VULNERABILITY**: Publication attempt correlation is unverified. |
| **Case 10** | **Missing response attachment:** Attachment key in `resp.answers` missing from inventory | Line 1302: `!inventoryKeysMap.has(trimmedKey)` | **FAIL** | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | ✅ **FAILS CLOSED**: Missing response attachment is rejected. |
| **Case 11** | **Wrong destination key:** Response references key A; journal committed key B | Lines 1302 & 1313 | **FAIL** | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` or `UNJOURNALED_OBJECT_DETECTED` | ✅ **FAILS CLOSED**: Mismatched attachment key cannot find matching pair. |
| **Case 12** | **Staging object exists but destination does not:** Response references destination | Line 1302: destination key absent from inventory | **FAIL** | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | ✅ **FAILS CLOSED**: Missing promoted destination object fails closed. (Note: If response answers erroneously referenced staging key, it would pass). |
| **Case 13** | **Destination exists but journal is missing:** Orphaned object in inventory | Lines 1276–1283 (`enforceTwoWayReconciliation = true`) | **FAIL** | `UNJOURNALED_OBJECT_DETECTED` | ✅ **FAILS CLOSED**: Two-way reconciliation detects orphaned objects. |
| **Case 14** | **Two conflicting journal entries:** Same key, different operations | Lines 1162–1171 (if identical timestamp) / Line 1175 (if different timestamps) | **BLOCKED** (identical ts) / **PASS** (different ts, evaluates latest) | `CAUSAL_ORDERING_AMBIGUOUS` (identical ts) | ⚠️ **CONDITIONAL FALSE-PASS**: If timestamps differ by 1ms, older conflicting write is discarded without warning. |
| **Case 15** | **Ambiguous CopyObject result:** Journal status is `AMBIGUOUS` | Line 954: `!VALID_ADDITION_TERMINAL_STATUSES.has(j.status)` | **FAIL** | `UNRESOLVED_JOURNAL_OPERATIONS` | ✅ **FAILS CLOSED**: Non-terminal status fails closed. |
| **Case 16** | **Incomplete MinIO inventory:** Truncated inventory file | Lines 1006–1010 (`INVENTORY_COUNT_MISMATCH`) or 1052–1056 (`INVENTORY_SIZE_MISMATCH`) | **FAIL** | `INVENTORY_COUNT_MISMATCH` or `INVENTORY_SIZE_MISMATCH` | ✅ **FAILS CLOSED**: Incomplete inventory mismatched against manifest counts fails closed. |
| **Case 17** | **Tampered recovery manifest:** Injected fields, modified paths, altered hashes | Lines 546–552, Lines 160–208, Lines 377–384 | **FAIL** | `UNKNOWN_CRITICAL_MANIFEST_FIELD`, `PATH_TRAVERSAL_DETECTED`, `CHECKSUM_MISMATCH` | ✅ **FAILS CLOSED** on tampering without manifest hash update. ⚠️ **FALSE PASS** if attacker recalculates manifest hashes (unsigned manifest). |

---

## 7. Concrete Code Vulnerability Findings & Proof References

### Finding FP-01: Silent PASS on PutObject with Null/Missing `payloadSize` and `payloadHash`
- **Location:** `server/src/utils/recoveryVerifier.js:1190–1213`
- **Mechanism:** Size and hash checks are gated by `typeof j.payloadSize === 'number'` and `if (j.payloadHash && invEntry.sha256)`. If either is null in `StorageJournal`, no error is recorded.
- **Impact:** An attacker or buggy upload path can write a journal record with `payloadSize: null` and `payloadHash: null`. An inventory record with arbitrary content will match and produce `PASS`.
- **Remediation:** Enforce that all committed `PutObject` records MUST specify a non-negative integer `payloadSize` and a valid 64-character hex `payloadHash`. If missing, emit `JOURNAL_PAYLOAD_SIZE_MISMATCH` and `JOURNAL_PAYLOAD_HASH_MISMATCH`.

### Finding FP-02: Zero Byte-Level Object Verification (Metadata Tautology)
- **Location:** `server/src/utils/recoveryVerifier.js:984–1058`
- **Mechanism:** The verifier consumes `inventory.json`. It never computes digests of raw storage objects.
- **Impact:** If `inventory.json` is generated from MongoDB metadata rather than MinIO block storage, corrupt or missing storage objects are invisible to the verifier.
- **Remediation:** Explicitly classify this architectural boundary in the report and add an optional deep-verification mode where an offline worker hashes raw S3/MinIO payload blobs if staged on disk.

### Finding FP-03: Response Attachment Cross-Check Disregards `responseId` and Attempt ID
- **Location:** `server/src/utils/recoveryVerifier.js:1309–1317`
- **Mechanism:** `journalEntries.some((e) => e.journal?.status === 'COMMITTED')` checks only key existence and status.
- **Impact:** A response attachment can be validated by a storage journal belonging to a different form, different response, or different publication attempt.
- **Remediation:** Update the journal lookup:
  ```javascript
  const hasMatchingJournal = journalEntries && journalEntries.some(
    (e) => e.journal?.status === 'COMMITTED' &&
           (!e.journal.responseId || String(e.journal.responseId) === String(resp._id))
  );
  ```

### Finding FP-04: Relational Fallback Bypass on CopyObject
- **Location:** `server/src/utils/recoveryVerifier.js:1214–1216`
- **Mechanism:** `if (j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash))` evaluates to false when both size and hash match.
- **Impact:** If metadata is populated, the verifier does not check `sourceKey` existence. This is necessary to accommodate post-commit staging cleanup, but creates a reliance on the integrity of the journal's hash.
- **Remediation:** If `sourceKey` is declared, verify that the journal's `payloadHash` matches the `PutObject` record for the `sourceKey` within MongoDB `storageJournals`, even if the staging object has been pruned from MinIO inventory.

### Finding FP-05: Missing Inventory `sha256` Field Silently Bypasses Cryptographic Verification
- **Location:** `server/src/utils/recoveryVerifier.js:1203` and `1237`
- **Mechanism:** `if (j.payloadHash && invEntry.sha256)` evaluates to false if `invEntry.sha256` is missing or undefined.
- **Impact:** If `inventory.json` provides only ETags or sizes without SHA-256, hash verification is completely skipped.
- **Remediation:** In Stage A / Stage D inventory validation, require that every object entry in `inventory.json` must possess a valid 64-character lowercase hex `sha256` property.

### Finding FP-06: Unsigned Recovery Manifest
- **Location:** `server/src/utils/recoveryVerifier.js:525–589`
- **Mechanism:** `manifest.json` is verified for schema, but has no cryptographic signature.
- **Impact:** An attacker who tampers with `backup.json` or `inventory.json` can recompute their SHA-256 digests, write them to `manifest.json`, and pass verification completely.
- **Remediation:** Implement asymmetric signing of `manifest.json` using an authorized operator public key (e.g. Ed25519 signature in `manifest.sig`).

### Finding FP-07: Silent Skip of Attachment Validation when `responses` Array is Omitted
- **Location:** `server/src/utils/recoveryVerifier.js:1287`
- **Mechanism:** `if (mongoData && Array.isArray(mongoData.responses))` silently skips attachment validation if `mongoData.responses` is missing or not an array.
- **Impact:** A truncated MongoDB backup omitting the `responses` collection passes Stage D without checking any attachments.
- **Remediation:** In Stage C, validate that `mongoData.responses` is a mandatory array property in `backup.json`.

---

## 8. Summary of Red Team Findings & Recommendations

1. **Enforce Strict Addition Metadata:**
   Modify `recoveryVerifier.js:1190` to require `payloadSize` and `payloadHash` on all `COMMITTED` additions (`PutObject`, `CopyObject`, `MultipartUpload`). Missing values must fail closed.
2. **Bind Journal to Response ID:**
   Assert `String(e.journal.responseId) === String(resp._id)` in the response attachment cross-check.
3. **Mandate Inventory SHA-256:**
   Fail closed if any entry in `inventory.json` lacks a valid SHA-256 digest.
4. **Enforce Mandatory `responses` Collection:**
   Add `mongoData.responses` to the mandatory Stage C schema validation.
5. **Digitally Sign Manifests:**
   Require an Ed25519 signature on `manifest.json` to prevent coordinated offline fabrication.

---
*End of Forensic Red Team Audit Report — Agent B (Phase 2D.1K.14.1.7.4.1)*
