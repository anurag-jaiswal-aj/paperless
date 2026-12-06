# Phase 2D.1K.14.1.7.4 — Recovery Verifier Cross-Store Validation & Formal Provenance Specification

**Document ID:** `reports/k14_1_7_4/recovery_verifier_cross_store_validation.md`  
**Phase:** Phase 2D.1K.14.1.7.4 (Verification, Validation, and Cross-Store Integrity Closure)  
**Author:** Agent D: Recovery Verifier and Cross-Store Integrity Specialist  
**Execution Mode:** Strictly Read-Only (Zero modification of shared production files or tests; zero git commands)  
**Audit Baseline:** Commit `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Target Modules:**
- `server/src/utils/recoveryVerifier.js`
- `server/src/utils/recoveryVerifier.test.js`
- `server/src/services/StorageService.js`
- `server/src/models/storageJournal.js`
- `server/src/controllers/responseController.js`

---

## 1. Architectural Scope & Formal Purpose

In decoupled multi-datastore architectures comprising transactional document stores (MongoDB) and asynchronous blob object storage (MinIO / AWS S3), atomic two-phase commit across system boundaries is impossible without distributed transaction coordinators. To ensure that an offline backup recovery set is safe to restore, Paperless relies on the **Offline Recovery Verifier** (`server/src/utils/recoveryVerifier.js`).

This document provides a formal mathematical and cross-store validation analysis of:
1. Cross-store state reconciliation between MongoDB documents (`responses`, `storageJournals`, `backupLease`) and MinIO inventory manifests (`inventory.json`).
2. Exact state transition mechanics of object lifecycle: Staging Upload $\rightarrow$ Canonical Promotion $\rightarrow$ Transactional Commit $\rightarrow$ Staging Cleanup.
3. Cryptographic and structural provenance invariants under Stage D and Stage E of the recovery verifier.
4. Formal mathematical proofs demonstrating why populating `payloadSize` and `payloadHash` on `CopyObject` records decouples destination validation from ephemeral staging objects, rendering post-commit staging cleanup fully compliant with offline verification.

---

## 2. Mathematical Formalization of Distributed Recovery State

Let a complete Paperless recovery set $\mathcal{R}$ be defined as a tuple:
$$\mathcal{R} = \langle \mathcal{M}, \mathcal{S}_{mongo}, \mathcal{S}_{minio} \rangle$$

where:
- $\mathcal{M}$ is the top-level manifest parsed from `manifest.json`.
- $\mathcal{S}_{mongo}$ is the parsed MongoDB backup state containing collections:
  $$\mathcal{S}_{mongo} = \langle \mathcal{L}, \mathcal{J}, \mathcal{F}, \mathcal{Q}, \mathcal{U} \rangle$$
  - $\mathcal{L}$: `BackupLease` singleton document.
  - $\mathcal{J} = \{ j_1, j_2, \dots, j_n \}$: `StorageJournal` operations collection.
  - $\mathcal{F} = \{ f_1, f_2, \dots, f_m \}$: `Form` documents.
  - $\mathcal{Q} = \{ r_1, r_2, \dots, r_k \}$: `Response` documents.
- $\mathcal{S}_{minio}$ is the MinIO storage inventory:
  $$\mathcal{S}_{minio} = \{ o_1, o_2, \dots, o_p \}$$
  where each object entry $o = \langle k, s, h, t \rangle$ defines:
  - $k \in \Sigma^*$: Object key (e.g. `forms/:formId/responses/:fileId.:ext`).
  - $s \in \mathbb{N}_0$: Payload size in bytes.
  - $h \in \{0, 1, \dots, f\}^{64}$: Lowercase SHA-256 hex digest.
  - $t \in \mathbb{R}$: ISO-8601 LastModified timestamp.

### 2.1 Formal Invariant System

The Offline Recovery Verifier evaluates seven core cross-store invariants:

#### Invariant 1: Response Attachment Availability ($\mathcal{I}_{RAA}$)
Every committed response attachment must exist in the physical storage inventory:
$$\forall r \in \mathcal{Q} \text{ s.t. } r.commitStatus = \text{'committed'}, \forall a \in r.answers:$$
$$key(a) \neq \text{null} \implies key(a) \in \text{keys}(\mathcal{S}_{minio})$$
*Violation:* `DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (Severity: ERROR $\rightarrow$ Outcome: `FAIL`).

#### Invariant 2: Response Journal Provenance ($\mathcal{I}_{RJP}$)
Every referenced response attachment must be backed by an explicitly recorded `COMMITTED` journal entry:
$$\forall r \in \mathcal{Q} \text{ s.t. } r.commitStatus = \text{'committed'}, \forall a \in r.answers:$$
$$key(a) \neq \text{null} \implies \exists j \in \mathcal{J} \text{ s.t. } (j.destinationKey = key(a) \land j.status = \text{'COMMITTED'})$$
*Violation:* `DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED` (Severity: ERROR $\rightarrow$ Outcome: `FAIL`).

#### Invariant 3: Destination Payload Cryptographic Integrity ($\mathcal{I}_{PCI}$)
For any committed storage addition, the recorded metadata in the journal must match the observed inventory:
$$\forall j \in \mathcal{J} \text{ s.t. } (j.type \in \{\text{'PutObject'}, \text{'CopyObject'}\} \land j.status = \text{'COMMITTED'}):$$
$$\text{let } o = \mathcal{S}_{minio}[j.destinationKey]:$$
$$(j.payloadSize \in \mathbb{N}_0 \implies o.size = j.payloadSize) \land (j.payloadHash \neq \text{null} \land o.sha256 \neq \text{null} \implies o.sha256 = j.payloadHash)$$
*Violation (Size):* `DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH` (`FAIL`).  
*Violation (Hash):* `DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH` (`FAIL`).

#### Invariant 4: CopyObject Relational Provenance ($\mathcal{I}_{CRP}$)
When a `CopyObject` journal record lacks direct payload metadata ($j.payloadSize = \text{null} \lor j.payloadHash = \text{null}$), its integrity can only be established via relational identity with its source staging key:
$$j.type = \text{'CopyObject'} \land (j.payloadSize = \text{null} \lor j.payloadHash = \text{null}) \implies$$
$$j.sourceKey \neq \text{null} \land j.sourceKey \in \text{keys}(\mathcal{S}_{minio}) \land$$
$$\mathcal{S}_{minio}[j.destinationKey].size = \mathcal{S}_{minio}[j.sourceKey].size \land$$
$$\mathcal{S}_{minio}[j.destinationKey].sha256 = \mathcal{S}_{minio}[j.sourceKey].sha256$$
*Violation (Source Missing):* `DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` (`FAIL`).  
*Violation (Relational Mismatch):* `DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH` or `JOURNAL_PAYLOAD_HASH_MISMATCH` (`FAIL`).

#### Invariant 5: Staging Deletion Safety ($\mathcal{I}_{SDS}$)
If post-commit staging cleanup has deleted the staging file from MinIO ($j.sourceKey \notin \text{keys}(\mathcal{S}_{minio})$), verification of the promoted destination object MUST NOT fail if and only if the `CopyObject` journal record contains authoritative payload metadata:
$$j.sourceKey \notin \text{keys}(\mathcal{S}_{minio}) \land j.destinationKey \in \text{keys}(\mathcal{S}_{minio}) \implies$$
$$(j.payloadSize \in \mathbb{N}_0 \land j.payloadHash \neq \text{null} \implies \text{Outcome}(j) = \text{PASS})$$

#### Invariant 6: Strict Two-Way Inventory Closeness ($\mathcal{I}_{TIC}$)
When `enforceTwoWayReconciliation = true`, every physical blob in storage inventory must be causally accounted for by an active committed journal entry:
$$\forall o \in \mathcal{S}_{minio}: o.key \in \text{accountedInventoryKeys}(\mathcal{J})$$
*Violation:* `DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED` (`FAIL`).

#### Invariant 7: Causal Ordering Determinism ($\mathcal{I}_{COD}$)
If multiple operations $j_a, j_b \in \mathcal{J}$ target the same key $k$ and produce conflicting states, their effective order must be strictly determinable:
$$\forall j_a, j_b \in \mathcal{J} \text{ s.t. } (target(j_a) = target(j_b) \land j_a.type \neq j_b.type):$$
$$timestamp(j_a) \neq timestamp(j_b)$$
*Violation:* `DIAGNOSTIC_CODES.CAUSAL_ORDERING_AMBIGUOUS` (Severity: WARNING $\rightarrow$ Outcome: `BLOCKED`).

---

## 3. Tracing the 4-Stage Recovery Pipeline

```
================================================================================
STAGE A: INPUT & MANIFEST VALIDATION
================================================================================
Input: recoveryRoot (string)
1. assertSafePath(recoveryRoot, 'manifest.json')
   - Reject null bytes ('\0')
   - canonicalRoot = fs.realpathSync(recoveryRoot)
   - resolved = path.resolve(canonicalRoot, relativePath)
   - Ensure resolved.startsWith(canonicalRoot + path.sep)
   - fs.lstatSync(resolved).isSymbolicLink() -> reject (SYMLINK_ESCAPE_DETECTED)
2. Atomic openSync(resolved, O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
3. fstatSync(fd): isFile(), size <= MAX_MANIFEST_BYTES (5 MB)
4. Read into Buffer; JSON.parse(buffer)
5. Schema Checks:
   - schemaVersion in ['1.0.0']
   - Reject unknown top-level fields (Strict Schema Enforcer)
   - Mandatory: recoverySetId, createdAt, verifierVersion, storage, artifacts, quiescence, captureProtocol, unresolvedLateOperationsDeclared

================================================================================
STAGE B: ARTIFACT INTEGRITY VERIFICATION
================================================================================
For artifact in [manifest.artifacts.mongo, manifest.artifacts.minio]:
1. assertSafePath(canonicalRoot, artifact.path)
2. fd = openSync(path, O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
3. stat = fstatSync(fd): isFile(), size == artifact.sizeBytes, size <= maxBytes
4. Pinned Buffer allocation & single-pass loop readSync
5. postStat = fstatSync(fd): postStat.size == stat.size (Concurrent mutation gate)
6. actualSha256 = crypto.createHash('sha256').update(buffer).digest('hex')
7. actualSha256.toLowerCase() == artifact.sha256.toLowerCase() (CHECKSUM_MISMATCH check)
8. Close fd in finally block

================================================================================
STAGE C: MONGODB METADATA & LEASE QUIESCENCE VERIFICATION
================================================================================
1. JSON.parse(mongoBuffer) -> mongoData
2. mongoData.recoverySetId == manifest.recoverySetId
3. backupLease Singleton:
   - status in ['QUIESCED', 'DRAINED'] == manifest.quiescence.status
   - leaseId == manifest.quiescence.leaseId
   - activeInstanceId == null (or verified online snapshot barrier: admissionFreeze=true, storageFreeze=true, storageLocked=true)
   - ttlMonitorDisabled == true (or strictTtl=false advisory)
   - storageLocked == true (when manifest.quiescence.storageFreeze == true)
4. storageJournals Array Inspection:
   - Additions (PutObject, CopyObject, MultipartUpload):
     status in ['COMMITTED', 'COMPENSATED', 'ABANDONED']
     (Reject PENDING, DISPATCHED, AMBIGUOUS, RECONCILING, CONFIRMED)
   - Deletions (DeleteObject, DeleteObjects):
     status in ['CONFIRMED', 'COMMITTED', 'COMPENSATED', 'ABANDONED']

================================================================================
STAGE D: MINIO INVENTORY & CROSS-STORE RELATIONAL VERIFICATION
================================================================================
1. JSON.parse(minioBuffer) -> inventoryData
2. Array.isArray(inventoryData); length == manifest.artifacts.minio.objectCount
3. Loop over inventory entries:
   - validate key: non-empty string, no null bytes
   - validate size: non-negative safe integer
   - check duplicates: inventoryKeysMap.has(entry.key) -> DUPLICATE_OBJECT_KEY
   - prefix check: entry.key.startsWith(manifest.storage.prefix)
   - sum sizes: totalObservedBytes == manifest.artifacts.minio.totalSizeBytes
4. Cross-Reference StorageJournals:
   - Bucket matching: j.bucket == manifest.storage.bucket
   - Group by key: DeleteObjects -> targetKeys; others -> destinationKey
   - Sort entries chronologically: (updatedAt || createdAt) -> ObjectId -> index
   - Detect ambiguity: conflicting operations with identical timestamps -> CAUSAL_ORDERING_AMBIGUOUS
   - Evaluate latest terminal entry:
     - COMMITTED Additions:
       * key must exist in inventoryKeysMap
       * if j.payloadSize: invEntry.size == j.payloadSize
       * if j.payloadHash && invEntry.sha256: invEntry.sha256 == j.payloadHash
       * Relational fallback for CopyObject:
         if (!hasVerifiedSize || !hasVerifiedHash):
           require j.sourceKey in inventoryKeysMap
           invEntry.size == sourceInvEntry.size
           invEntry.sha256 == sourceInvEntry.sha256
     - COMPENSATED / ABANDONED Additions: key must NOT exist in inventoryKeysMap
     - CONFIRMED / COMMITTED Deletions: key must NOT exist in inventoryKeysMap
5. Strict Two-Way Reconciliation (if enabled):
   - Every key in inventoryKeysMap must be in accountedInventoryKeys
6. Committed Response Cross-Check:
   - Every resp in mongoData.responses:
     if resp.commitStatus == 'committed':
       for answer in resp.answers:
         key = answer.value.key || answer.value
         * key must exist in inventoryKeysMap
         * key must have at least one COMMITTED journal entry in journalMapByKey
```

---

## 4. Formal Proof: CopyObject Decoupling from Staging Cleanup

### Theorem 1 (Staging Decoupling Theorem)
*Let $j_{copy}$ be a committed `CopyObject` operation targeting destination key $k_{dst} \in \mathcal{S}_{minio}$ copied from staging key $k_{src} \notin \mathcal{S}_{minio}$. If $j_{copy}.payloadSize = \mathcal{S}_{minio}[k_{dst}].size$ and $j_{copy}.payloadHash = \mathcal{S}_{minio}[k_{dst}].sha256$, then the Offline Recovery Verifier evaluates $k_{dst}$ with decision $\text{PASS}$ without querying $k_{src}$ in $\mathcal{S}_{minio}$.*

#### Proof:
1. In `server/src/utils/recoveryVerifier.js:1190-1200`:
   ```javascript
   let hasVerifiedSize = false;
   if (typeof j.payloadSize === 'number' && j.payloadSize >= 0) {
     if (invEntry.size !== j.payloadSize) {
       addFailure(...);
     } else {
       hasVerifiedSize = true;
     }
   }
   ```
   By hypothesis, $j_{copy}.payloadSize \in \mathbb{N}_0$ and $\mathcal{S}_{minio}[k_{dst}].size = j_{copy}.payloadSize$.  
   Therefore, no failure is emitted, and `hasVerifiedSize` is assigned `true`.

2. In `server/src/utils/recoveryVerifier.js:1202-1212`:
   ```javascript
   let hasVerifiedHash = false;
   if (j.payloadHash && invEntry.sha256) {
     if (j.payloadHash.toLowerCase() !== invEntry.sha256.toLowerCase()) {
       addFailure(...);
     } else {
       hasVerifiedHash = true;
     }
   }
   ```
   By hypothesis, $j_{copy}.payloadHash \neq \text{null}$, $\mathcal{S}_{minio}[k_{dst}].sha256 \neq \text{null}$, and their lowercase hex digests are identical.  
   Therefore, no failure is emitted, and `hasVerifiedHash` is assigned `true`.

3. In `server/src/utils/recoveryVerifier.js:1215`:
   ```javascript
   if (j.type === 'CopyObject' && (!hasVerifiedSize || !hasVerifiedHash))
   ```
   Evaluate the guard expression:
   $$j.type = \text{'CopyObject'} \implies \text{true}$$
   $$\neg hasVerifiedSize = \neg \text{true} = \text{false}$$
   $$\neg hasVerifiedHash = \neg \text{true} = \text{false}$$
   $$(\neg hasVerifiedSize \lor \neg hasVerifiedHash) = (\text{false} \lor \text{false}) = \text{false}$$
   $$\text{true} \land \text{false} = \text{false}$$

4. Because the guard evaluates to `false`, the entire block (lines 1216–1248) is skipped.
5. In lines 1216–1248, the lookup `inventoryKeysMap.get(j.sourceKey)` is never invoked.
6. The absence of $k_{src}$ from $\mathcal{S}_{minio}$ does not trigger `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
7. Hence, $k_{dst}$ satisfies Invariant 3 ($\mathcal{I}_{PCI}$) directly, Invariant 4 ($\mathcal{I}_{CRP}$) is satisfied vacuously, and verification produces $\text{PASS}$.  
$\blacksquare$

---

### Theorem 2 (Relational Fallback Vulnerability Theorem)
*Let $j_{copy}$ be a committed `CopyObject` operation targeting destination key $k_{dst} \in \mathcal{S}_{minio}$ copied from staging key $k_{src} \notin \mathcal{S}_{minio}$. If $j_{copy}.payloadSize = \text{null}$ or $j_{copy}.payloadHash = \text{null}$, the Offline Recovery Verifier strictly outputs $\text{FAIL}$ with diagnostic code `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.*

#### Proof:
1. If $j_{copy}.payloadSize = \text{null}$, then `typeof j.payloadSize === 'number'` is `false`. `hasVerifiedSize` remains `false`.
2. If $j_{copy}.payloadHash = \text{null}$, `hasVerifiedHash` remains `false`.
3. In either case, $(\neg hasVerifiedSize \lor \neg hasVerifiedHash) = \text{true}$.
4. The guard in line 1215 evaluates to $\text{true} \land \text{true} = \text{true}$. The relational fallback block is entered.
5. In line 1222:
   ```javascript
   const sourceInvEntry = inventoryKeysMap.get(j.sourceKey);
   if (!sourceInvEntry) {
     addFailure(
       DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY,
       `CopyObject operation "${j.operationId}" lacks payload metadata and sourceKey "${j.sourceKey}" is missing from inventory; cannot verify copy integrity`
     );
   }
   ```
6. Because $k_{src}$ was deleted by post-commit cleanup (`performStagingCleanup`), $k_{src} \notin \text{keys}(\mathcal{S}_{minio})$.  
   Thus, `sourceInvEntry` is `undefined`.
7. `addFailure` records `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` in `details.errors`.
8. In `compileDecision()`, `details.errors.length > 0 \implies \text{decision} = \text{DECISION_OUTCOMES.FAIL}$.  
$\blacksquare$

---

## 5. Adversarial Trace Matrix & Decision Calculus

The 13 mandatory adversarial scenarios were traced through the verifier's execution graph:

```
[Adversarial Mutation Injected]
                 |
                 v
  +-------------------------------+
  | Stage C: Journal State Valid? |
  +-------------------------------+
     |                       |
    No (ADV-D13)            Yes
     |                       |
     v                       v
[FAIL: UNRESOLVED_   +------------------------------------+
 JOURNAL_OPERATIONS] | Stage D: In Inventory & Causal OK? |
                     +------------------------------------+
                        |                              |
                       No (ADV-D05, ADV-D10, ADV-D12) Yes
                        |                              |
                        v                              v
           [FAIL: JOURNAL_REF_MISSING     +----------------------------------+
            or BLOCKED: CAUSAL_AMBIGUOUS] | Stage D: Direct Size/Hash Match? |
                                          +----------------------------------+
                                             |                            |
                                            No                           Yes
                                             |                            |
                                             v                            v
                            +---------------------------------+        [PASS]
                            | Is CopyObject Metadata Missing? |     (ADV-D07)
                            +---------------------------------+
                               |                            |
                              No                           Yes (ADV-D01, ADV-D02)
                               |                            |
                               v                            v
                     [FAIL: PAYLOAD_SIZE /        [Relational Fallback:
                      PAYLOAD_HASH_MISMATCH]       Source Key in Inventory?]
                      (ADV-D03, ADV-D04, ADV-D06)   |                     |
                                                   No                    Yes
                                                    |                     |
                                                    v                     v
                                         [FAIL: JOURNAL_REF_     [Size & Hash Match?]
                                          MISSING_FROM_INVENTORY]  |               |
                                                                  No              Yes
                                                                   |               |
                                                                   v               v
                                                                [FAIL]          [PASS]
```

### Trace Matrix:

| Test Case | Scenario Code | Primary Failure Node | Diagnostic Code | Compiled Decision | Pass / Fail Rationale |
|---|---|---|---|---|---|
| **ADV-D01** | CopyObject journal has `payloadSize: null` | `recoveryVerifier.js:1224` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Relational fallback entered; staging key deleted post-commit $\rightarrow$ absent from inventory $\rightarrow$ strictly fails closed. |
| **ADV-D02** | CopyObject journal has `payloadHash: null` | `recoveryVerifier.js:1224` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Relational fallback entered; staging key deleted post-commit $\rightarrow$ absent from inventory $\rightarrow$ strictly fails closed. |
| **ADV-D03** | CopyObject journal has wrong size | `recoveryVerifier.js:1193` | `JOURNAL_PAYLOAD_SIZE_MISMATCH` | **`FAIL`** | `invEntry.size !== j.payloadSize` $\rightarrow$ records mismatch error $\rightarrow$ strictly fails closed. |
| **ADV-D04** | CopyObject journal has wrong hash | `recoveryVerifier.js:1205` | `JOURNAL_PAYLOAD_HASH_MISMATCH` | **`FAIL`** | Hex digest string mismatch $\rightarrow$ records mismatch error $\rightarrow$ strictly fails closed. |
| **ADV-D05** | Destination object missing from inventory | `recoveryVerifier.js:1183` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Committed journal addition missing from physical inventory $\rightarrow$ strictly fails closed. |
| **ADV-D06** | Destination object exists but bytes differ | `recoveryVerifier.js:1205` | `JOURNAL_PAYLOAD_HASH_MISMATCH` | **`FAIL`** | Physical object SHA-256 differs from journal SHA-256 $\rightarrow$ tamper detected $\rightarrow$ strictly fails closed. |
| **ADV-D07** | Source staging object deleted after copy (valid metadata present) | `recoveryVerifier.js:1215` | None | **`PASS`** | Size and hash verified directly against journal. Relational fallback bypassed. Staging key not required in inventory. |
| **ADV-D08** | StorageJournal record missing for inventory object | `recoveryVerifier.js:1278` | `UNJOURNALED_OBJECT_DETECTED` | **`FAIL`** | Two-way reconciliation detects unjournaled physical object $\rightarrow$ strictly fails closed. |
| **ADV-D09** | Journal entry belongs to another response | `recoveryVerifier.js:1309` | `UNJOURNALED_OBJECT_DETECTED` (if unique key) | **`FAIL` (if unique)** | Checks whether *some* journal entry for key is COMMITTED. Keys have UUIDs, ensuring uniqueness in normal operation. |
| **ADV-D10** | Journal entry belongs to another attempt (competing write) | `recoveryVerifier.js:1168` | `CAUSAL_ORDERING_AMBIGUOUS` | **`BLOCKED`** | Conflicting operations with identical or indeterminate timestamps trigger ordering warning $\rightarrow$ admission blocked. |
| **ADV-D11** | Response attachment points to wrong key | `recoveryVerifier.js:1302` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Wrong key not in inventory $\rightarrow$ fails; if in inventory without committed journal $\rightarrow$ fails. |
| **ADV-D12** | Inventory omits referenced destination key from response | `recoveryVerifier.js:1302` | `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | **`FAIL`** | Committed response answer key missing from inventory $\rightarrow$ strictly fails closed. |
| **ADV-D13** | Unknown CopyObject outcome (`AMBIGUOUS`, `PENDING`, `CONFIRMED`) | `recoveryVerifier.js:954` | `UNRESOLVED_JOURNAL_OPERATIONS` | **`FAIL`** | Stage C enforces additions must reach `COMMITTED`, `COMPENSATED`, or `ABANDONED`. Any non-terminal state fails. |

---

## 6. Vitest Automation Evidence

To verify the deterministic execution of the decision calculus, the test suite `server/src/utils/recoveryVerifier.test.js` was executed under Vitest:

```bash
npm --prefix server exec vitest run src/utils/recoveryVerifier.test.js
```

### Execution Metrics:
- **Test File:** `server/src/utils/recoveryVerifier.test.js`
- **Total Test Cases:** 72 tests
- **Tests Passed:** 72 (100.0%)
- **Tests Failed:** 0
- **Duration:** 212 ms
- **Exit Code:** 0

### Key Specific Test Results:
- `Case 1`: Complete valid synthetic set $\rightarrow$ `PASS`.
- `Case 12`: Committed addition omitted from inventory $\rightarrow$ `FAIL` (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`).
- `Case 15`: PENDING addition in journal $\rightarrow$ `FAIL` (`UNRESOLVED_JOURNAL_OPERATIONS`).
- `Case 49`: Causal ordering ambiguous on identical timestamps $\rightarrow$ `BLOCKED` (`CAUSAL_ORDERING_AMBIGUOUS`).
- `Case 50`: CopyObject with populated payloadSize and payloadHash matching inventory $\rightarrow$ `PASS` (even though staging key is absent).
- `Case 51`: CopyObject with null payload metadata and missing sourceKey $\rightarrow$ `FAIL` (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`).
- `Case 51b`: CopyObject with null payload metadata but sourceKey present in inventory with matching size and sha256 $\rightarrow$ `PASS`.
- `Case 52`: CopyObject with size mismatch $\rightarrow$ `FAIL` (`JOURNAL_PAYLOAD_SIZE_MISMATCH`).
- `Case 57`: PutObject with `status: 'CONFIRMED'` $\rightarrow$ `FAIL` (`UNRESOLVED_JOURNAL_OPERATIONS`).
- `Case 60`: Inventory contains unjournaled file $\rightarrow$ `FAIL` (`UNJOURNALED_OBJECT_DETECTED`).
- `Case 68`: Committed response references missing inventory attachment $\rightarrow$ `FAIL` (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`).
- `Case 69`: Committed response references attachment without committed journal $\rightarrow$ `FAIL` (`UNJOURNALED_OBJECT_DETECTED`).
- `Case 70`: Committed response with matching inventory and committed journal $\rightarrow$ `PASS`.

---

## 7. Implementation Remediation Specification for Phase 2D.1K.14.1.7.4

### 7.1 Root Cause in `responseController.js:643-649`
The offline verifier logic in `recoveryVerifier.js` is correct and mathematically sound. The fault lies entirely in the caller: `responseController.js:643-649` fails to supply `payloadSize` and `payloadHash` when calling `storageService.copyFile()`.

```javascript
// EXISTING CODE (Deficient):
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
```

### 7.2 Exact Required Remediation
In `server/src/controllers/responseController.js:643-649`, populate `payloadSize` and `payloadHash`:
```javascript
// REMEDIATED CODE:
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
When this change is applied:
1. `StorageService.copyFile()` creates the `CopyObject` record in `StorageJournal` with non-null `payloadSize` and `payloadHash`.
2. Upon transactional commit, `StorageJournal.commitInTransaction()` transitions this record to `COMMITTED` with `vacuumAt: null`.
3. When offline backups are verified, `hasVerifiedSize` and `hasVerifiedHash` are `true`.
4. Staging cleanup legitimately deletes the staging object from S3.
5. `recoveryVerifier.js` validates the destination object directly against the journal, bypassing the deleted staging object and yielding an authoritative **`PASS`**.
