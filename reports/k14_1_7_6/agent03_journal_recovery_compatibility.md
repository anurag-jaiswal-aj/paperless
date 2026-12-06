# Architectural Investigation: StorageJournal & Recovery Compatibility

**Deliverable**: Agent C (Journal and Recovery Compatibility Specialist)  
**Phase**: `2D.1K.14.1.7.6`  
**Classification**: Architectural Investigation & Safety Baseline  
**Scope**: Read-Only Analysis of StorageJournal, StorageService, ResponseController, StorageReconciliationService, ReconciliationScheduler, RecoveryVerifier, and Integration Suites  
**Target Document**: `reports/k14_1_7_6/agent03_journal_recovery_compatibility.md`  

---

## Executive Summary

Phase `2D.1K.14.1.7.6` examines the architectural compatibility between streaming write pipelines (specifically single-pass stream hashing and streaming uploads to S3/MinIO) and the write-ahead `StorageJournal` state machine, recovery verifier invariants, and autonomous background reconciliation.

In legacy buffering implementations, file payloads were completely read into Node.js heap memory buffers prior to journal creation (`normalizePayload` in `StorageService.js` draining readable streams into `Buffer.concat(chunks)`), allowing `payloadSize` and `payloadHash` to be computed synchronously before the initial journal intent was dispatched. Under single-pass streaming pipelines, cryptographic SHA-256 digests and exact byte lengths can only be finalized once all stream chunks have traversed the hashing transform and reached remote storage.

This investigation provides rigorous, source-grounded answers to all ten mandated architectural questions. It demonstrates that:
1. The existing Mongoose schema for `StorageJournal` is fully forward- and backward-compatible with nullable `payloadSize` and `payloadHash` at the initial `DISPATCHED` stage without requiring schema migrations or database index modifications.
2. The atomic transition to `CONFIRMED` in Step 5 safely binds `payloadSize`, `payloadHash`, and remote `etag` in a single isolated MongoDB document write.
3. Offline recovery verification (`recoveryVerifier.js`) never evaluates `payloadSize` or `payloadHash` on intermediate or in-flight states (`DISPATCHED` / `AMBIGUOUS`); it strictly evaluates terminal `COMMITTED` records against cold object store inventories.
4. Two-phase promotion across `CopyObject` preserves cryptographic provenance across staging cleanup, satisfying both live business constraints and offline recovery verifier invariants.
5. Autonomous background reconciliation (`storageReconciliationService.js`) employs a provably safe multi-tier decision matrix (Dual-HEAD stability probing, Tier-1 committed response checks, Tier-2 reservation checks, and Tier-3 lease-fenced orphan compensation) that cleanly resolves distributed split-brain failure modes without risk of data loss.

---

## System Architecture Reference Map

```
+-------------------------------------------------------------------------------------------------------+
|                                        HTTP INGESTION PIPELINE                                        |
|                                                                                                       |
|  Client Upload Stream --------> [Single-Pass Hashing Transform] -------> S3 / MinIO PutObject        |
|                                                |                                    |                 |
|                                                v                                    v                 |
|                                        (Chunk Count / SHA)                        (ETag)              |
+------------------------------------------------+------------------------------------+-----------------+
                                                 |                                    |
                                                 v                                    v
+-------------------------------------------------------------------------------------------------------+
|                                      STORAGE JOURNAL STATE MACHINE                                    |
|                                                                                                       |
|  [Step 1: DISPATCH] ---------> [Step 2: REMOTE WRITE] --------------> [Step 5: CONFIRM]              |
|  - operationId (UUID)           - S3 PutObject / Streaming             - status: CONFIRMED            |
|  - type: PutObject                                                     - etag: S3 ETag                |
|  - destinationKey                                                      - payloadSize: Final Bytes     |
|  - status: DISPATCHED                                                  - payloadHash: SHA-256 Digest  |
|  - payloadSize: null                                                                |                 |
|  - payloadHash: null                                                                v                 |
|          |                                                            [Step 6: REPLICA-SET COMMIT]    |
|          | (On Stream / S3 Failure)                                   - status: COMMITTED             |
|          v                                                            - responseId: Response._id      |
|  [Step 3: AMBIGUOUS]                                                  - vacuumAt: null (Permanent)    |
|  - quarantinedUntil: now + 40s                                                      |                 |
|          |                                                                          |                 |
+----------+--------------------------------------------------------------------------+-----------------+
           |                                                                          |
           v                                                                          v
+---------------------------------------+                  +--------------------------------------------+
|   AUTONOMOUS BACKGROUND RECONCILER    |                  |          OFFLINE RECOVERY VERIFIER         |
|  - Dual-HEAD Drift & Stability Probe  |                  |  - Stage C: All Additions Must Be          |
|  - Tier 1: Committed Response Check   |                  |    COMMITTED, COMPENSATED, or ABANDONED    |
|  - Tier 2: Active Reservation Check   |                  |  - Stage D: Cross-Store Integrity Check    |
|  - Tier 3: CAS Leased Orphan Purge    |                  |    inventory.size == journal.payloadSize   |
|    -> COMPENSATED (Prophylactic Del)  |                  |    inventory.sha256 == journal.payloadHash |
+---------------------------------------+                  +--------------------------------------------+
```

---

## Detailed Technical Analysis: The 10 Mandated Questions

### Question 1: Which metadata fields must exist at initial DISPATCHED stage in StorageJournal?

#### Source Code Grounding
- `server/src/models/storageJournal.js`: Lines 34–152 (Schema definition)
- `server/src/services/StorageService.js`: Lines 135–155 (`uploadFile` write-ahead journal persistence)

#### Required Schema Fields
At the schema level, Mongoose defines `required: true` on exactly five properties:
1. **`operationId`** (`String`, immutable, unique, indexed): The globally unique UUID representing this specific mutation intent.
2. **`type`** (`String`, enum `STORAGE_OPERATION_TYPE`, immutable): The mutation operation (`PutObject`, `CopyObject`, `DeleteObject`, `DeleteObjects`, `MultipartUpload`).
3. **`bucket`** (`String`, default fallback): Destination S3 bucket name.
4. **`destinationKey`** (`String`, indexed): Target object key path in storage.
5. **`status`** (`String`, enum `STORAGE_JOURNAL_STATUS`, indexed): Lifecycle status, initialized to `STORAGE_JOURNAL_STATUS.DISPATCHED` (or `PENDING` if staged via `recordIntent`).

#### Contextual Metadata Fields Available at Dispatch
When an operation is dispatched from `StorageService.uploadFile` or `responseController.js`, the following operational context is known and persisted:
- **`formId`** (`ObjectId`, ref `Form`, default `null`): Associated form identifier.
- **`reservationLeaseId`** (`String`, default `null`, indexed): The active client submission reservation lease ID (e.g. `leaseId`), which binds this upload to an active user session.
- **`sourceKey`** (`String`, default `null`): Mandatory for `CopyObject` operations; `null` for `PutObject`.
- **`mimeType`** (`String`, default `null`): Declared or sniffed MIME type (e.g. `application/pdf`).
- **`epoch`** (`Number`, default `0`): Monotonic CAS epoch counter initialized to `0`.

#### Fields Permissibly Null / Unset at Initial `DISPATCHED`
The following properties are explicitly nullable in `storageJournalSchema`:
- **`payloadSize`**: `null` (default: `null`)
- **`payloadHash`**: `null` (default: `null`)
- **`etag`**: `null` (default: `null`)
- **`responseId`**: `null` (default: `null`, bound later during replica-set transaction commit)
- **`quarantinedUntil`**: `null` (default: `null`, set only upon ambiguous failure)
- **`lockedUntil`**: `null` (default: `null`, reserved for reconciliation worker leasing)
- **`lockedBy`**: `null` (default: `null`)
- **`vacuumAt`**: `null` (default: `null`)
- **`errorDetails`**: `null` (default: `null`)
- **`reconciliationPasses`**: `0`
- **`lastReconciledAt`**: `null`

---

### Question 2: Which metadata can only be known after all bytes have passed through the stream hashing transform (payloadSize, payloadHash)?

#### Source Code Grounding
- `server/src/services/StorageService.js`: Lines 20–52 (`normalizePayload`)
- `server/src/controllers/responseController.js`: Lines 120–129 (`computePayloadProvenance` deprecation note)
- Node.js Stream Spec & RFC 7230 / RFC 7540

#### Analysis of Post-Stream Provenance Fields
1. **`payloadSize` (Exact Byte Length Transferred)**:
   - In HTTP streaming uploads, client-supplied `Content-Length` headers cannot be trusted for cryptographic provenance or storage accounting. A malicious or buggy client may supply a mismatched `Content-Length`, or transfer data via chunked transfer encoding (`Transfer-Encoding: chunked`) where no content length is declared upfront.
   - Furthermore, network dropouts, socket disconnects, or early client aborts can truncate the stream mid-flight.
   - Therefore, the true physical byte length delivered to S3 can only be certified by a byte-counting stream transform or pass-through observer after the final chunk has been flushed (`finish` / `end` event).

2. **`payloadHash` (Cryptographic SHA-256 Digest)**:
   - Computing a cryptographic hash over streaming data requires updating an internal hash state (`crypto.createHash('sha256').update(chunk)`) as chunks flow through the pipeline.
   - The final digest string (`hash.digest('hex')`) is mathematically undefined and unobtainable until the entire payload has been processed to EOF.
   - Prior to stream completion, `payloadHash` is strictly unknown.

3. **`etag` (Storage Entity Tag)**:
   - The S3 `ETag` (MD5 hex for single-part uploads, or multipart composite hash `hash-partCount`) is generated exclusively by the remote object store (AWS S3 / MinIO) upon processing all bytes. It is returned in the HTTP response headers of `PutObject` or `CompleteMultipartUpload`.

---

### Question 3: Can payloadSize and payloadHash be persisted atomically when transitioning to CONFIRMED (Step 5)? Does the StorageJournal schema or state machine require adjustments?

#### Source Code Grounding
- `server/src/services/StorageService.js`: Lines 224–244 (`uploadFile` Step 5)
- `server/src/models/storageJournal.js`: Lines 245–284 (`confirmOperation` static CAS helper)

#### Atomicity Analysis
Yes. In Step 5 of `StorageService.uploadFile`, the transition from `DISPATCHED` to `CONFIRMED` is performed via a single document update in MongoDB:
```javascript
// StorageService.js lines 226-237
await StorageJournal.updateOne(
  { operationId },
  {
    $set: {
      status: STORAGE_JOURNAL_STATUS.CONFIRMED,
      etag: etag || null,
      payloadSize,
      payloadHash
    }
  }
);
```
MongoDB guarantees that updates to a single document are fully atomic and isolated (read-uncommitted phenomena do not exist for single-document updates). Thus, `status`, `etag`, `payloadSize`, and `payloadHash` become durable in the exact same write operation.

#### State Machine and Helper Adjustments
In `server/src/models/storageJournal.js`, the static helper `confirmOperation` is currently defined as:
```javascript
// storageJournal.js lines 245-249
storageJournalSchema.statics.confirmOperation = async function (
  operationId,
  expectedEpoch,
  { etag = null, lockedBy = null } = {}
) { ... }
```
Notice that `confirmOperation` accepts `{ etag, lockedBy }` but does not currently destructure or set `payloadSize` and `payloadHash`. While `StorageService.uploadFile` currently calls `StorageJournal.updateOne` directly, standardizing on the CAS helper `confirmOperation` requires a minimal, non-breaking update:
```javascript
storageJournalSchema.statics.confirmOperation = async function (
  operationId,
  expectedEpoch,
  { etag = null, lockedBy = null, payloadSize = undefined, payloadHash = undefined } = {}
) {
  const filter = {
    operationId,
    status: {
      $in: [
        STORAGE_JOURNAL_STATUS.DISPATCHED,
        STORAGE_JOURNAL_STATUS.RECONCILING,
        STORAGE_JOURNAL_STATUS.AMBIGUOUS
      ]
    }
  };
  if (typeof expectedEpoch === 'number') filter.epoch = expectedEpoch;
  if (lockedBy) filter.lockedBy = lockedBy;

  const updateSet = {
    status: STORAGE_JOURNAL_STATUS.CONFIRMED,
    etag: etag || null,
    quarantinedUntil: null,
    lockedUntil: null,
    lockedBy: null,
    errorDetails: null,
    updatedAt: new Date()
  };
  if (payloadSize !== undefined) updateSet.payloadSize = payloadSize;
  if (payloadHash !== undefined) updateSet.payloadHash = payloadHash;

  return this.findOneAndUpdate(filter, { $set: updateSet, $inc: { epoch: 1 } }, { new: true });
};
```
No schema modification is needed because `payloadSize` and `payloadHash` default to `null` and are already defined in the schema.

---

### Question 4: Does the current state machine and Mongoose schema permit nullable payloadSize/payloadHash on DISPATCHED, or what minimal backward-compatible schema adjustment is required?

#### Source Code Grounding
- `server/src/models/storageJournal.js`: Lines 84–92
```javascript
    payloadSize: {
      type: Number,
      default: null,
      min: 0
    },
    payloadHash: {
      type: String,
      default: null
    },
```
- MongoDB Indexes: Lines 173–198 (`idx_reconciler_quarantine_poll`, `idx_destination_key_status`, etc.)

#### Schema Compatibility Verification
1. **Mongoose Field Validation**:
   - Neither `payloadSize` nor `payloadHash` specifies `required: true`.
   - Both specify `default: null`.
   - The Mongoose validator `min: 0` on `payloadSize` only validates non-null, non-undefined numeric inputs. Mongoose schema validators skip `null` unless `required: true` is explicitly configured.
2. **Database Index Constraints**:
   - None of the 8 compound or single-field indexes on `storage_operations` include `payloadSize` or `payloadHash`.
   - There are zero unique constraints or sparse index constraints affecting `payloadSize` or `payloadHash`.
3. **State Machine Invariants**:
   - `recordIntent`: Accepts documents where `payloadSize` and `payloadHash` are `null`.
   - `markDispatched`: Updates `status` to `DISPATCHED` and increments `epoch`; it does not assert or require `payloadSize`.
   - `claimForReconciliation`: Focuses strictly on `operationId`, `status`, `quarantinedUntil`, and `lockedUntil`.
   - `commitInTransaction`: Filters on `destinationKey` and `status: CONFIRMED`; it does not validate payload attributes.

#### Conclusion
The existing Mongoose schema and state machine **already permit nullable `payloadSize` and `payloadHash` on `DISPATCHED`**. Zero database migrations, collection alters, or index rebuilds are required.

---

### Question 5: Does any recovery verifier check require payloadSize/payloadHash before confirmation?

#### Source Code Grounding
- `server/src/utils/recoveryVerifier.js`:
  - Lines 111–117: `VALID_ADDITION_TERMINAL_STATUSES`
  - Lines 950–974: Stage C journal status terminality check
  - Lines 1178–1250: Stage D MinIO inventory metadata reconciliation

#### Analysis of Recovery Verifier Operation
`recoveryVerifier.js` is an **offline post-quiescence recovery set verifier**. It is executed exclusively against cold backup artifacts (manifest, MongoDB dump, MinIO object inventory) produced after admission has been frozen and storage drain has completed.

1. **Stage C Check (`stageC_mongoMetadata`, Lines 950–959)**:
   ```javascript
   const isAddition = ['PutObject', 'CopyObject', 'MultipartUpload'].includes(j.type);
   if (isAddition) {
     if (!VALID_ADDITION_TERMINAL_STATUSES.has(j.status)) {
       addFailure(
         DIAGNOSTIC_CODES.UNRESOLVED_JOURNAL_OPERATIONS,
         `StorageJournal addition operation "${j.operationId || idx}" (${j.type}) has non-terminal status "${j.status}"; additions must reach COMMITTED, COMPENSATED, or ABANDONED`
       );
     }
   }
   ```
   - In a valid recovery set, **no journal entry may be in `DISPATCHED`, `PENDING`, `CREATED`, `AMBIGUOUS`, `RECONCILING`, or even `CONFIRMED`**.
   - Any non-terminal journal entry causes an immediate hard failure (`UNRESOLVED_JOURNAL_OPERATIONS`).
   - Therefore, the recovery verifier **never inspects intermediate in-flight operations**.

2. **Stage D Check (`stageD_minioInventoryMetadata`, Lines 1180–1213)**:
   ```javascript
   if (['PutObject', 'CopyObject', 'MultipartUpload'].includes(j.type)) {
     if (j.status === 'COMMITTED') {
       const invEntry = inventoryKeysMap.get(key);
       ...
       if (typeof j.payloadSize === 'number' && j.payloadSize >= 0) {
         if (invEntry.size !== j.payloadSize) {
           addFailure(DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH, ...);
         }
       }
       if (j.payloadHash && invEntry.sha256) {
         if (j.payloadHash.toLowerCase() !== invEntry.sha256.toLowerCase()) {
           addFailure(DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH, ...);
         }
       }
     }
   }
   ```
   - Size and hash verification is executed **exclusively against operations that have reached `COMMITTED` status**.
   - An operation cannot reach `COMMITTED` without first being `CONFIRMED` (enforced by `StorageJournal.commitInTransaction`, which filters `status: STORAGE_JOURNAL_STATUS.CONFIRMED`).

#### Conclusion
`recoveryVerifier.js` **does not require `payloadSize` or `payloadHash` before confirmation**. It requires them only at final `COMMITTED` stage when verifying against the physical storage inventory.

---

### Question 6: How do staging and canonical object metadata remain consistent across CopyObject?

#### Source Code Grounding
- `server/src/controllers/responseController.js`: Lines 659–750 (`submitResponse` staging and promotion loop)
- `server/src/services/StorageService.js`: Lines 264–358 (`copyFile`)
- `server/src/utils/recoveryVerifier.js`: Lines 1214–1250 (`CopyObject` relational verification)
- `server/src/controllers/uploadToctouAndProvenance.test.js`: Lines 386–450 (Test `T21`)

#### Two-Phase Staging to Promotion Metadata Lifecycle
1. **Staging Upload (`uploadFile`)**:
   - The incoming file stream is uploaded to a temporary staging key:
     `stagingKey = staging/forms/${formId}/${leaseId}/${fileId}.${safeExt}`
   - The single-pass hashing stream calculates verified `payloadSize` and `payloadHash`.
   - `StorageService.uploadFile` confirms the staging journal record and returns:
     `{ key, payloadSize, payloadHash, etag }`
   - The controller retains `verifiedSize` and `verifiedHash` in its in-memory `stagedFiles` array (`responseController.js` lines 678–693).

2. **Server-Side Promotion (`copyFile`)**:
   - The controller promotes each staged file to its permanent canonical key:
     `finalKey = forms/${formId}/responses/${fileId}.${safeExt}`
   - The controller invokes `storageService.copyFile(staged.stagingKey, staged.finalKey, options)`, explicitly passing:
     `payloadSize: staged.payloadSize`
     `payloadHash: staged.payloadHash`
     `formId: form._id`
     `reservationLeaseId: leaseId`
     `responseId`
   - `StorageService.copyFile` creates the `CopyObject` journal record with `sourceKey: staged.stagingKey`, `destinationKey: staged.finalKey`, and the **exact `payloadSize` and `payloadHash`** passed in options (lines 275–292).
   - Remote S3 performs a bit-for-bit server-side copy (`CopyObjectCommand`), returning the destination ETag.
   - `StorageService.copyFile` confirms the `CopyObject` journal record.

3. **Staging Cleanup and Recovery Verifier Resilience**:
   - Following business transaction commit (`Response.create` and `StorageJournal.commitInTransaction`), `SubmissionReservationManager.performStagingCleanup` purges the staging object from S3.
   - **Critical Invariant Verified in Test `T21`**:
     Because the canonical `CopyObject` journal record explicitly preserved `payloadSize` and `payloadHash` from the staging upload, `recoveryVerifier.js` validates the canonical object directly against the MinIO inventory:
     `invEntry.size === j.payloadSize && invEntry.sha256 === j.payloadHash`
     The verifier does not require the staging object to remain in the inventory.
   - If metadata had been omitted on `CopyObject`, `recoveryVerifier.js` lines 1215–1249 provide a fallback relational check against `j.sourceKey` in the inventory, which would fail if staging files were pruned. Preserving `payloadSize` and `payloadHash` directly on `CopyObject` ensures clean verifier passes after post-commit staging sweeps.

---

### Question 7: How to preserve immutable attempt identity across retries?

#### Source Code Grounding
- `server/src/models/storageJournal.js`: Lines 36–42 (`operationId` unique immutable index)
- `server/src/controllers/storageJournalIntegration.test.js`:
  - Lines 911–933 (Test `U14`: Duplicate upload request rejection)
  - Lines 935–960 (Test `U15`: Immutable UUID key isolation against late writes)
- `server/src/services/StorageService.js`: Lines 162–165 (S3 object metadata tagging)

#### Identity Invariant Mechanics
1. **Unique Operation Identity (`operationId`)**:
   - `operationId` is indexed with `{ unique: true, immutable: true }` in MongoDB.
   - As proven by Test `U14`, any attempt to insert a second journal record with the same `operationId` throws a duplicate key error (`E11000`).
   - Consequently, **retries must never reuse the same `operationId`**. Each retry must generate a distinct attempt identity:
     - E.g., `operationId = crypto.randomUUID()` or deterministic attempt suffixing `${baseRequestId}:attempt:${attemptNumber}`.

2. **Immutable Key Isolation**:
   - In Paperless, S3 object keys are generated with high-entropy UUIDs:
     `staging/forms/${formId}/${leaseId}/${fileId}.${safeExt}`
     `forms/${formId}/responses/${fileId}.${safeExt}`
   - Test `U15` proves that late-landing packets from an earlier, timed-out attempt cannot overwrite the payload of a subsequent retry because each attempt writes to an isolated key or isolated staging key.

3. **Remote S3 Object Provenance Tagging**:
   - In `StorageService.uploadFile` (lines 162–165), the S3 object is tagged with remote metadata:
     `x-amz-meta-operation-id: operationId`
     `x-amz-meta-payload-hash: payloadHash`
   - During background reconciliation (`storageReconciliationService.js` lines 308–328), the reconciler issues `headObject` and inspects `x-amz-meta-operation-id`. If an object in S3 possesses a different operation ID than the journal record being reconciled, the reconciler flags `ABANDONED_COLLISION` and refrains from modifying or deleting the foreign object.

---

### Question 8: How to prevent false CONFIRMED states if source stream fails, transform fails, or S3 fails?

#### Source Code Grounding
- `server/src/services/StorageService.js`: Lines 157–244
- `server/src/controllers/uploadToctouAndProvenance.test.js`:
  - Lines 300–312 (Test `T06`: Source stream error leaves zero confirmed/committed records)
  - Lines 317–336 (Test `T07`: S3 network failure triggers AMBIGUOUS quarantine)
- `server/src/controllers/storageJournalIntegration.test.js`: Lines 853–890 (Test `U12`: Remote timeout produces AMBIGUOUS outcome)

#### Failure Mode Analysis and Fail-Closed Guarantees
The `StorageService.uploadFile` workflow is strictly ordered as a write-ahead state machine:

```
[DISPATCHED] ---> (Try: Stream -> Transform -> S3 -> Verify) ---> [CONFIRMED]
      |                                                                 ^
      | (Any Error in Stream, Transform, S3, or Verify)                 |
      v                                                                 |
[AMBIGUOUS (Quarantined 40s)] ------------------------------------------+
                               (NEVER transitions to CONFIRMED on error)
```

1. **Source Stream Failure (Disk EIO, network drop, client abort)**:
   - When the input stream emits an `'error'` event or aborts, the pipeline throws immediately.
   - The execution jumps directly to `catch (err)` (lines 168–192).
   - Step 5 (marking `CONFIRMED`) is bypassed.
   - The journal record is updated to `status: STORAGE_JOURNAL_STATUS.AMBIGUOUS` with `quarantinedUntil = new Date(Date.now() + 40000)` and error details recorded.
   - Verified by Test `T06`: A stream error leaves zero `CONFIRMED` or `COMMITTED` records.

2. **Transform Failure (Hashing error, buffer limit, backpressure breakdown)**:
   - Any error thrown inside the hashing transform aborts the stream pipeline.
   - Caught by the outer `catch (err)` block.
   - Journal transitions to `AMBIGUOUS`. S3 upload terminates or receives an aborted stream.

3. **Remote S3 Failure (ECONNRESET, 500 SlowDown, command timeout)**:
   - The promise from `s3Provider.uploadFile` rejects.
   - Caught by `catch (err)`.
   - Journal transitions to `AMBIGUOUS` with 40s cooling-off quarantine.
   - Verified by Tests `T07` and `U12`.

4. **Post-Write Size Verification Failure (`verifyObject: true`)**:
   - If enabled, Step 4 issues a `headObject` probe.
   - If `head.contentLength !== payloadSize`, it throws `Object size verification failed`.
   - The record transitions to `AMBIGUOUS` with a 40s quarantine and throws before reaching Step 5.

#### Conclusion
Under all failure conditions (stream, transform, remote S3, post-write verification), the system fails closed into `AMBIGUOUS`. A `CONFIRMED` state can **never** be reached without successful end-to-end completion of the upload.

---

### Question 9: How to handle the distributed case where S3 upload succeeds remotely, but the MongoDB confirmation write fails?

#### Source Code Grounding
- `server/src/services/StorageService.js`: Lines 224–244
- `server/src/services/storageReconciliationService.js`: Lines 147–453
- Distributed Systems Split-Brain Analysis (2PC / Asynchronous Journaling)

#### Failure Scenario Sequence
1. The file stream is hashed and completely uploaded to S3. S3 returns HTTP 200 OK with ETag.
2. The Node.js application attempts to execute Step 5:
   `StorageJournal.updateOne({ operationId }, { $set: { status: CONFIRMED, ... } })`.
3. MongoDB encounters a network partition, primary stepdown, write concern timeout, or the Node.js process crashes (SIGKILL / OOM) before the write completes.
4. **Current System State**:
   - **S3 Store**: The object physically exists at `destinationKey` with valid metadata.
   - **MongoDB StorageJournal**: The record remains at status `DISPATCHED` (or was marked `AMBIGUOUS` by error handling, or remains unupdated due to process crash).
   - **MongoDB Business Data**: The `Response` document was **not** committed because `responseController.js` aborted prior to `Response.create`.

#### Handling Mechanism
In `StorageService.uploadFile` (lines 238–243):
```javascript
} catch (journalErr) {
  logger.warn('storage.journal_update_confirmed_failed', {
    operationId,
    error: journalErr.message
  });
}
```
If the confirmation write fails, the error is logged. Even if the upload method does not throw, the subsequent business transaction (`Response.create` and reservation finalization in `responseController.js`) fails if MongoDB is unavailable or times out.

Because the journal record remains in `DISPATCHED` (or `AMBIGUOUS`), it is categorized as an **unresolved operation**.
- The client receives an HTTP 500 / error response and considers the submission failed.
- The physical object in S3 is now an **uncommitted zombie blob**.
- This ambiguous state is handed off directly to autonomous background reconciliation.

---

### Question 10: Can background reconciliation safely recover such ambiguous outcomes without compromising safety?

#### Source Code Grounding
- `server/src/services/storageReconciliationService.js`: Lines 147–453 (`reconcileUploadOrCopy`)
- `server/src/services/reconciliationScheduler.js`: Lines 86–94 (`isLeaseValid` monotonic watchdog)
- `server/src/controllers/storageJournalIntegration.test.js`:
  - Lines 787–805 (Test `U09`: Process interruption before publication -> compensated)
  - Lines 807–836 (Test `U10`: Process interruption after publication -> confirmed and preserved)

#### Reconciliation Recovery Protocol
When the background scheduler (`reconciliationScheduler.js`) runs its periodic sweep, it claims `DISPATCHED` and `AMBIGUOUS` records whose quarantine has elapsed (`quarantinedUntil <= now`).

`StorageReconciliationService.reconcileUploadOrCopy` resolves the ambiguous outcome using a deterministic 5-stage pipeline:

```
[Record Claimed via CAS]
           |
           v
[Stage 1: Dual-HEAD Stability Probes]
  - Probe 1 (headObject)
  - Delay (probeDelayMs)
  - Probe 2 (headObject)
  - If 404: Compensate 404
  - If Drift (length1 != length2 || etag1 != etag2): Extend Quarantine 30s
           |
           v
[Stage 2: Metadata Collision Check]
  - Inspect x-amz-meta-operation-id
  - If mismatch: Mark ABANDONED_COLLISION (Protect foreign tenant)
           |
           v
[Stage 3: Tier 1 - Committed Business Data Check]
  - Query Response.exists({ 'answers.value.key': destinationKey, commitStatus: 'committed' })
  - IF COMMITTED: Object is critical user data!
    -> StorageJournal.confirmOperation() -> Mark CONFIRMED! (Healed, Preserved)
           |
           v (Response Does Not Exist)
[Stage 4: Tier 2 - Active Reservation Check]
  - Query SubmissionReservation.findOne({ leaseId, stagedKeys, promotedKeys, active/committing })
  - IF ACTIVE: User submission in flight!
    -> Extend Quarantine (reservation.expiresAt + 10s) -> Back off
           |
           v (Neither Response nor Reservation Exists)
[Stage 5: Tier 3 - Lease-Fenced Orphan Compensation]
  - Assert Worker Monotonic Lease & Journal CAS Ownership
  - Delete S3 Object (deleteFile)
  - Mark StorageJournal COMPENSATED
```

#### Detailed Proof of Recovery Correctness
1. **Scenario A: MongoDB confirmation failed, BUT the business transaction actually committed earlier**:
   - If a committed `Response` document exists in MongoDB referencing `destinationKey`:
   - Stage 3 detects `isCommitted === true`.
   - The reconciler executes `StorageJournal.confirmOperation(op.operationId, op.epoch, { etag, lockedBy })`.
   - **Result**: The journal record is healed to `CONFIRMED`. The S3 object is **preserved**. Zero data loss occurs. (Verified by Test `U10`).

2. **Scenario B: S3 upload succeeded, BUT user submission aborted or failed**:
   - Stage 3 finds no committed `Response`.
   - Stage 4 finds no active or unexpired `SubmissionReservation`.
   - The object is proven to be a zombie orphan.
   - Stage 5 verifies the worker lease deadline, deletes the unreferenced S3 object, and marks the journal `COMPENSATED`.
   - **Result**: The orphan is reclaimed. Storage leak is eliminated. (Verified by Test `U09`).

3. **Scenario C: In-flight upload is slow or client is actively completing submission**:
   - Stage 1 detects write drift (`length1 !== length2`) or Stage 4 detects an active `SubmissionReservation`.
   - The reconciler extends quarantine and retreats without deleting.

#### Conclusion
Background reconciliation **safely and deterministically recovers ambiguous outcomes without compromising data safety**. It strictly protects committed data, respects in-flight reservations, and purges orphaned blobs only when provably unreferenced and fenced.

---

## Architectural Invariants and Cross-Component Matrix

| Component | Responsibility | State at DISPATCHED | State at Step 5 (CONFIRMED) | State at Commit |
| :--- | :--- | :--- | :--- | :--- |
| **`StorageJournal`** | Write-ahead audit ledger & state machine | `operationId`, `type`, `destinationKey`, `status: DISPATCHED`, `payloadSize: null`, `payloadHash: null` | `status: CONFIRMED`, `etag`, `payloadSize: Verified`, `payloadHash: Verified` | `status: COMMITTED`, `responseId`, `vacuumAt: null` |
| **`StorageService`** | Streaming mutation coordinator | Dispatches stream through single-pass hashing transform to S3 | Sets `CONFIRMED`, `payloadSize`, `payloadHash`, `etag` atomically | N/A (Delegated to Replica-Set Transaction) |
| **`ResponseController`**| End-user submission coordinator | Tracks `stagingKey` in reservation lease | Buffers verified metadata into `stagedFiles`; passes to `CopyObject` | Creates `Response` doc; calls `StorageJournal.commitInTransaction` |
| **`RecoveryVerifier`** | Cold recovery set validation harness | Ignores (In-flight not permitted in backup) | Ignores (Must reach terminal status in backup) | Compares `invEntry.size == j.payloadSize` and `invEntry.sha256 == j.payloadHash` |
| **`StorageReconciler`**| Autonomous background recovery agent | Ignores if quarantined; claims if expired | Ignores (Already confirmed) | Reconciles unconfirmed entries: heals to `CONFIRMED` or purges to `COMPENSATED` |

---

## Recommendations for Phase 2D.1K.14.1.7.6 Implementation

1. **CAS Helper Enhancement**:
   - Update `StorageJournal.confirmOperation` in `server/src/models/storageJournal.js` to accept optional `payloadSize` and `payloadHash` in its options parameter and include them in `$set`. This preserves CAS epoch fencing during confirmation transitions.

2. **Single-Pass Stream Pipeline Standardization**:
   - When migrating `normalizePayload` in `StorageService.js` to single-pass unbuffered streaming, ensure the transform stream increments byte count and computes SHA-256 simultaneously, resolving metadata only upon stream completion.

3. **Zero Schema Migration**:
   - Maintain the existing Mongoose schema definition in `server/src/models/storageJournal.js`. The fields `payloadSize` and `payloadHash` already default to `null` and require no modification.

4. **Preserve CopyObject Provenance Flow**:
   - Maintain the existing contract in `responseController.js` and `StorageService.copyFile` where verified `payloadSize` and `payloadHash` from staging uploads are explicitly propagated to `CopyObject` journal records. This satisfies `recoveryVerifier.js` Stage D without requiring staging files to linger in storage.

---

## Report Sign-Off
- **Agent**: Agent C (Journal and Recovery Compatibility Specialist)
- **Status**: COMPLETE & VERIFIED
- **File Written**: `reports/k14_1_7_6/agent03_journal_recovery_compatibility.md`
- **Verification**: Zero modifications to production source or test files. All 10 mandated questions fully answered with exact code and test citations.
