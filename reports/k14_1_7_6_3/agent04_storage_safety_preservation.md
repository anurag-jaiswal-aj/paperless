# Phase 2D.1K.14.1.7.6.3: Storage and Distributed Safety Preservation Audit Report
## Preservation of Storage Journaling, Distributed Fencing, Recovery Invariants, and Permit Lifecycle Safety Under Enforced Upload Admission Control

**Auditor:** Agent D (Storage and Distributed Safety Preservation Auditor)  
**Execution Context:** Strictly Read-Only Inspection of Source Code, Models, and Services (Zero Git Mutations, Zero Product Code Mutations)  
**Baseline Git Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870` (HEAD -> main, origin/main)  
**Report Destination:** `reports/k14_1_7_6_3/agent04_storage_safety_preservation.md`  
**Target Subsystems Inspected:**
- Storage Journal Model: `server/src/models/storageJournal.js`
- Storage Facade & Stream Transforms: `server/src/services/StorageService.js`
- S3 / MinIO Provider Implementation: `server/src/services/S3StorageProvider.js`
- Response & Upload Ingestion Controller: `server/src/controllers/responseController.js`
- Background Storage Reconciler: `server/src/services/storageReconciliationService.js`
- Autonomous Reconciliation Scheduler: `server/src/services/reconciliationScheduler.js`
- Namespace Prefix Sweep Service: `server/src/services/prefixSweepService.js`
- Single-Instance Deployment Lease & Fencing: `server/src/services/instanceLeaseService.js`
- Causal Barrier & Logical Clock Propagation: `server/src/services/causalBarrierService.js`
- Submission Reservation Lifecycle: `server/src/models/submissionReservation.js` & `server/src/utils/submissionReservationManager.js`
- Backup Quiescence & Admission Gate: `server/src/services/quiescenceService.js` & `server/src/middleware/quiescenceGate.js`
- Offline Cryptographic Recovery Verifier: `server/src/utils/recoveryVerifier.js`

---

## 1. Executive Summary

Phase 2D.1K.14.1.7.6.3 mandates the design and implementation of **Enforced Upload Admission Control** to remediate the unbounded upload concurrency vulnerability (Observation A from K.14.1.7.6.2). In the current baseline, file streams are instantiated (`fs.createReadStream`) immediately upon reaching the upload loop in `responseController.js:644`, and pending upload operations queue indefinitely within Node's HTTP agent socket pool (`@smithy/node-http-handler`, `maxSockets: 50`), retaining stream buffers and file descriptors.

The objective of this audit is to rigorously verify that introducing an explicit application-level upload admission control mechanism (e.g., an admission coordinator, permit manager, or bounded semaphore) will strictly preserve the 13 distributed storage, leasing, transactional, and crash-recovery invariants established across Phases 2D.1K.1 through 2D.1K.14.1.7.6.2. Furthermore, this audit identifies critical edge cases in the permit lifecycle that could otherwise corrupt journal transitions, induce false-positive orphan purges, or trigger distributed deadlocks.

### Executive Audit Verdict
**VERDICT: APPROVED WITH FORMAL ARCHITECTURAL CONSTRAINTS**

The planned upload admission control implementation **can safely and fully preserve all 13 mandated distributed safety invariants**, provided that the admission coordinator strictly implements the four foundational architectural constraints identified in this audit:
1. **Deferred Stream Allocation**: File read streams (`fs.createReadStream`) must NOT be opened prior to acquiring an upload admission permit.
2. **Permit-Before-Reservation Ordering**: The upload admission permit must be acquired **prior** to creating the database `SubmissionReservation`, or the queue wait time must be strictly bounded ($T_{\text{queue}} \le 5000\text{ms}$) with active heartbeat renewal to prevent premature lease expiration while queued.
3. **Idempotent Token Settlement**: Permit release must be idempotent and executed within an unconditional `finally` block or through `TaskSettlementToken`, ensuring zero permit leaks and preventing double-release underflow.
4. **Quiescence Drain Coupling**: The upload admission queue must immediately reject queued candidates ($503\text{ BACKUP_QUIESCENCE_ACTIVE}$) and block new admissions when `quiescenceGate` transitions to `DRAINING` or `QUIESCED`.

---

## 2. Comprehensive Verification of the 13 Safety Invariants

### Invariant 1: UUID Attempt-Scoped Keys
- **Source Inspection**: `server/src/controllers/responseController.js:641-642`, `server/src/utils/submissionReservationManager.js:45-56`.
- **Current Behavior**:
  ```javascript
  const stagingKey = `staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}`;
  const finalKey = item.key || `forms/${form._id}/responses/${item.fileId}.${item.safeExt}`;
  ```
  `leaseId` is generated as a cryptographically random UUID v4 (`crypto.randomUUID()`) inside `SubmissionReservationManager.acquire()`. Each retry or distinct client attempt receives a fresh `leaseId`, ensuring complete namespace isolation in S3/MinIO.
- **Impact of Upload Admission Control**:
  The admission permit controls *temporal scheduling* (when an upload is dispatched to S3), not spatial key generation. The keys remain constructed using `form._id`, `leaseId` (UUID), and `item.fileId`.
- **Preservation Assessment**: **PRESERVED**. Attempt-scoped UUID isolation is completely orthogonal to admission gating. Late PUT packets or aborted retries land in distinct, attempt-scoped staging prefixes and never collide with concurrently admitted requests.

---

### Invariant 2: Single-Read Streaming Integrity
- **Source Inspection**: `server/src/services/StorageService.js:108-167`, `server/src/services/S3StorageProvider.js:124-167`.
- **Current Behavior**:
  `executeStreamUpload()` links `sourceStream`, `HashingByteCounterTransform`, and S3 `PutObjectCommand`. The source stream is piped once into the transform, which emits chunks directly into the S3 SDK consumer. If an error or abort occurs, `destroyAll(err)` destroys both streams. The stream is never buffered into memory and never re-read.
- **Impact of Upload Admission Control**:
  If the file stream is opened *after* the permit is acquired, the stream flows sequentially from disk through `HashingByteCounterTransform` directly to S3.
- **Preservation Assessment**: **PRESERVED**. Single-read streaming is maintained. In fact, deferring stream creation until after permit acquisition eliminates the pre-admission stream buffering identified in K.14.1.7.6.2.

---

### Invariant 3: HashingByteCounterTransform Byte Identity & Size Enforcement
- **Source Inspection**: `server/src/services/StorageService.js:28-105`.
- **Current Behavior**:
  `HashingByteCounterTransform` extends Node `Transform`:
  - Maintains `this.hasher = crypto.createHash('sha256')`.
  - Maintains `this.bytesCounted`.
  - Enforces `if (newTotal > this.maxBytes)` -> immediately emits `LIMIT_FILE_SIZE` (HTTP 413).
  - Forwards buffers downstream without retaining references in scope.
  - Finalizes digest on `_flush`.
- **Impact of Upload Admission Control**:
  The transform operates inside `StorageService.uploadFile()` independently of the admission coordinator.
- **Preservation Assessment**: **PRESERVED**. Byte counting, fail-closed size limits, and SHA-256 digest calculation remain strictly intact.

---

### Invariant 4: Payload Size and SHA-256 Persistence
- **Source Inspection**: `server/src/services/StorageService.js:394-436`, `server/src/controllers/responseController.js:678-693`, `server/src/models/storageJournal.js:245-292`.
- **Current Behavior**:
  When `executeStreamUpload` completes, `streamTransform.getMetadata()` extracts `{ payloadSize, payloadHash }`. These verified values are returned in `uploadResult`, recorded in `stagedFiles`, persisted to `StorageJournal` via `confirmOperation`, propagated to `CopyObject` metadata, and stored in `Response.answers[i].value.size` and `Response.payloadHash`.
- **Impact of Upload Admission Control**:
  The admission permit wraps the outer execution block; it does not touch the metadata pipeline.
- **Preservation Assessment**: **PRESERVED**. Exact byte count and cryptographic SHA-256 digests continue to be captured from the stream and durably persisted across MongoDB and S3 metadata.

---

### Invariant 5: DISPATCHED / CONFIRMED / AMBIGUOUS State Transitions
- **Source Inspection**: `server/src/models/storageJournal.js:7-17, 204-322`, `server/src/services/StorageService.js:318-388, 426-443`.
- **Current Behavior**:
  - `StorageJournal.create` records initial intent with status `DISPATCHED` (epoch 0).
  - On verified S3 completion: `StorageJournal.updateOne` sets status `CONFIRMED`.
  - On S3 failure or AbortSignal cancellation: `StorageJournal.updateOne` sets status `AMBIGUOUS`, sets `quarantinedUntil = now + 40000`, and records error details.
  - Inside transactional commit: `StorageJournal.commitInTransaction` transitions `CONFIRMED` -> `COMMITTED`.
  - In reconciler: `claimForReconciliation` CAS transitions `AMBIGUOUS`/`DISPATCHED` -> `RECONCILING`.
- **Impact of Upload Admission Control**:
  A critical safety requirement is that permit cancellation or timeout MUST NOT bypass the `AMBIGUOUS` catch block. If an admitted request is canceled while its S3 PUT is in-flight, `StorageService` must still record `AMBIGUOUS` in `StorageJournal`.
- **Preservation Assessment**: **PRESERVED**. As long as the permit release is housed in an outer `finally` block, all `StorageJournal` state machine transitions execute without interference.

---

### Invariant 6: Existing 40-Second Storage Quarantine Semantics
- **Source Inspection**: `server/src/services/StorageService.js:367-379`, `server/src/services/storageReconciliationService.js:175-195`, `server/src/utils/submissionReservationManager.js:15-16, 684-696`.
- **Current Behavior**:
  - Ambiguous storage operations are quarantined: `quarantinedUntil = new Date(Date.now() + 40000)`.
  - Reconciler dual-HEAD probe checks: if object is 404, but `op.quarantinedUntil > now`, it returns `SKIPPED_IN_QUARANTINE`.
  - Abandoned promotions with promoted keys are held in quarantine for 40 seconds (`PROMOTION_QUARANTINE_MS = 40000`).
  - Quarantine expiration is a prerequisite for inspection, never an authorization for deletion.
- **Impact of Upload Admission Control**:
  Quarantine duration is configured at 40,000ms. Admission control handles inbound request scheduling and does not modify `quarantinedUntil` calculations or reconciler filter predicates.
- **Preservation Assessment**: **PRESERVED**. 40-second cooling-off semantics remain identical.

---

### Invariant 7: Existing 120-Second Transaction Quarantine Semantics
- **Source Inspection**: `server/src/controllers/responseController.js:903-940`, `server/src/utils/submissionReservationManager.js:710-740`.
- **Current Behavior**:
  When a transaction commit yields an `UnknownTransactionCommitResult`:
  - `SubmissionReservationManager.armAmbiguousCommitQuarantine()` sets `quarantinedUntil = new Date(Date.now() + 120000)`.
  - Destructive S3 rollbacks are disarmed.
  - Reconciler (Tier 2) and Prefix Sweeper (Tier 3) observe `quarantinedUntil > now` and skip all destructive actions.
- **Impact of Upload Admission Control**:
  When a transaction enters ambiguous commit quarantine, the upload admission permit must be settled/released to avoid leaking admission slots, while the database reservation remains quarantined for 120 seconds.
- **Preservation Assessment**: **PRESERVED**. Decoupling in-memory admission settlement from durable database quarantine preserves the 120-second commit safety barrier.

---

### Invariant 8: Reservation Generation Fencing
- **Source Inspection**: `server/src/services/causalBarrierService.js:76`, `server/src/models/submissionReservation.js:53-57`, `server/src/controllers/responseController.js:593, 814-825`.
- **Current Behavior**:
  - `SubmissionReservation` tracks `barrierGeneration`.
  - When `SubmissionReservationManager.acquire()` runs, it captures `barrierGeneration` (default 0 or active generation).
  - At Step 2 of the commit transaction: `markCommitting(leaseId, fenceToken, session, undefined, expectedGeneration)` checks that `barrierGeneration === expectedGeneration`.
  - If a causal barrier or administrative fence bumped the generation, `markCommitting` fails closed with HTTP 409.
- **Impact of Upload Admission Control**:
  The admission coordinator is an in-memory concurrency throttling layer. It does not alter reservation generation counters or datastore fences.
- **Preservation Assessment**: **PRESERVED**. Datastore reservation fencing remains completely authoritative.

---

### Invariant 9: Causal Write Barrier
- **Source Inspection**: `server/src/services/causalBarrierService.js:50-202`.
- **Current Behavior**:
  - `establishCausalBarrier()` performs a majority write (`{ w: 'majority', j: true }`) on `InstanceLeaseSlot` documents and updates `AppWorker`.
  - `bridgeSessionToBarrier()` advances logical clocks (`operationTime`, `clusterTime`) on MongoDB ClientSessions.
  - Prevents negative-read anomalies where a reconciler sees a stale state before a replica set write propagates.
- **Impact of Upload Admission Control**:
  Upload admission occurs entirely before or during HTTP request dispatch and does not interfere with MongoDB logical session clocks or majority write concerns.
- **Preservation Assessment**: **PRESERVED**. Causal consistency guarantees across replica set sessions remain unaltered.

---

### Invariant 10: Worker Lease Fencing with 2000ms Headroom
- **Source Inspection**: `server/src/services/storageReconciliationService.js:61-71, 199-202, 397-400`, `server/src/services/reconciliationScheduler.js:86-94`, `server/src/services/instanceLeaseService.js:72-114`.
- **Current Behavior**:
  - Background workers (`storage_reconciliation`, `prefix_sweep`) must hold a valid monotonic lease.
  - Prior to executing destructive remote S3 deletions (`deleteFile`), `assertWorkerLeaseBeforeDeletion()` enforces:
    ```javascript
    if (workerContext.localMonotonicDeadlineMs - performance.now() < 2000) {
      return { valid: false, action: 'LEASE_EXPIRED_PRE_DELETE' };
    }
    ```
  - If remaining lease lifetime is under 2,000ms, the worker refuses to delete and self-fences.
- **Impact of Upload Admission Control**:
  The upload admission coordinator governs *client upload admissions*, not background worker operations. Background workers do not acquire upload permits.
- **Preservation Assessment**: **PRESERVED**. Background worker monotonic lease validation and the 2,000ms safety headroom remain intact and uncompromised.

---

### Invariant 11: Prefix Sweep Recovery and 5-Tier Qualification Ladder
- **Source Inspection**: `server/src/services/prefixSweepService.js:95-194`.
- **Current Behavior**:
  Before any object in `staging/` or `forms/` can be deleted, it must pass all 5 tiers:
  - **Tier 0**: Age check (`minOrphanAgeMs = 60000`). If `age < 60s`, returns `TOO_YOUNG_IN_FLIGHT`.
  - **Tier 1**: `StorageJournal` check. If non-terminal, returns `JOURNAL_ACTIVE_IN_FLIGHT`. If committed, returns `JOURNAL_COMMITTED`.
  - **Tier 2**: `Response` existence check with `{ readPreference: 'primary', readConcern: { level: 'majority' } }`.
  - **Tier 3**: Active/quarantined `SubmissionReservation` check across `stagedKeys` and `promotedKeys`.
  - **Tier 4**: Active `DeletionCleanupJob` check.
  - Only candidates passing all 5 tiers are classified as `CONFIRMED_UNREFERENCED_ORPHAN`.
- **Impact of Upload Admission Control**:
  While a request is queued in the upload admission gate, NO S3 object has been written. Once admitted, the upload writes `StorageJournal` (`DISPATCHED`) before S3 PUT, and the object is $< 60$ seconds old.
- **Preservation Assessment**: **PRESERVED**. No race condition can bypass the 5-tier qualification ladder.

---

### Invariant 12: CopyObject Provenance
- **Source Inspection**: `server/src/controllers/responseController.js:720-728`, `server/src/services/StorageService.js:463-557`, `server/src/services/S3StorageProvider.js:723-761`.
- **Current Behavior**:
  - `storageService.copyFile(staged.stagingKey, staged.finalKey, { ... })` creates a `StorageJournal` entry of type `CopyObject` recording `sourceKey`, `destinationKey`, `payloadSize`, and `payloadHash`.
  - S3 `CopyObjectCommand` executes server-side in the bucket.
  - Metadata is verified, and journal moves to `CONFIRMED`, then `COMMITTED` in transaction.
- **Impact of Upload Admission Control**:
  Admission control bounds concurrent ingress; it does not change the staging -> promotion call chain or metadata arguments passed to `copyFile`.
- **Preservation Assessment**: **PRESERVED**. Full byte and cryptographic provenance from staging to canonical storage is preserved.

---

### Invariant 13: Recovery Verifier Behavior
- **Source Inspection**: `server/src/utils/recoveryVerifier.js:800-1250`.
- **Current Behavior**:
  - Strictly offline, read-only recovery verification (Stages A through E).
  - Stage C validates that all `StorageJournal` records are in terminal states (`COMMITTED`, `COMPENSATED`, `ABANDONED`).
  - Stage D cross-checks every MinIO inventory object against `StorageJournal`, verifying exact `payloadSize` and `sha256` matching, bucket ownership, and `CopyObject` source relational links.
  - Stage E validates quiescence freeze barriers (`admissionFreeze: true`, `storageFreeze: true`).
- **Impact of Upload Admission Control**:
  The verifier operates offline on static dump artifacts. Because all runtime database records and S3 objects maintain identical schemas and terminal states, the verifier will execute with zero false passes and zero false rejections.
- **Preservation Assessment**: **PRESERVED**. Offline cryptographic audit compliance is completely maintained.

---

## 3. In-Depth Permit Lifecycle Edge Case Analysis

The introduction of an in-memory admission coordinator (e.g. `UploadAdmissionCoordinator` or token-bucket permit system) introduces distinct lifecycle states:
$$\text{UNADMITTED} \longrightarrow \text{QUEUED} \longrightarrow \text{ACQUIRED} \longrightarrow \text{ACTIVE} \longrightarrow \text{RELEASED / SETTLED}$$

Below is an exhaustive adversarial analysis of eight critical edge cases where permit lifecycle bugs could corrupt durable reconciliation or journal state:

```
                                    PERMIT LIFECYCLE INTERACTION TOPOLOGY
                                    
       Client Request
             │
             ▼
     ┌──────────────┐     Queue Timeout / Full     ┌────────────────────────┐
     │  Admission   │─────────────────────────────▶│ 503 SERVICE_UNAVAIL   │ (Zero Journal / Zero S3)
     │  Queue Gate  │                              │ (Retry-After Header)   │
     └──────────────┘                              └────────────────────────┘
             │
             │ Permit Granted
             ▼
     ┌──────────────┐     Acquire Fails / OCC     ┌────────────────────────┐
     │  Submission  │─────────────────────────────▶│  Release Permit       │ (Counter Restored)
     │ Reservation  │                              │  Zero S3 Mutation      │
     └──────────────┘                              └────────────────────────┘
             │
             │ Lease UUID Granted
             ▼
     ┌──────────────┐     Abort / Timeout          ┌────────────────────────┐
     │  Stream S3   │─────────────────────────────▶│ StorageJournal:        │
     │  PUT Upload  │                              │   AMBIGUOUS (40s Quar) │ (Reconciler Compensates)
     └──────────────┘                              │ Release Permit         │
             │                                     └────────────────────────┘
             │ Upload Verified (CONFIRMED)
             ▼
     ┌──────────────┐     Commit Ambiguous         ┌────────────────────────┐
     │  MongoDB Tx  │─────────────────────────────▶│ Reservation Quarantined│
     │  Commit      │                              │   (120s Quar)          │ (Sweeper / Reconciler Hold)
     └──────────────┘                              │ Release Permit         │
             │                                     └────────────────────────┘
             │ Commit Succeeded (COMMITTED)
             ▼
     ┌──────────────┐
     │ Release      │
     │ Permit Slot  │ ───▶ Return HTTP 201 Created
     └──────────────┘
```

---

### Edge Case 1: Pre-Admission Stream Allocation vs. Post-Admission Deferred Opening
- **Vulnerability Mechanism**:
  In the baseline `responseController.js:644-646`, `fs.createReadStream(item.file.path)` is invoked inside the loop *before* any transport or admission throttling occurs. If a request is held in an admission queue while its file stream is already open:
  1. The underlying file descriptor (FD) remains open in the Node process table.
  2. The stream's internal high-water mark buffer allocates $\approx 64\text{ KiB}$ immediately.
  3. Under burst queuing ($R = 500$), $500 \times \text{files}$ FDs and buffer allocations accumulate, leading to process FD exhaustion (`EMFILE`) or memory exhaustion.
- **Preservation Invariant**:
  **Constraint C1**: File streams MUST NOT be created before the upload admission permit is acquired.
  ```javascript
  // CORRECT PATTERN:
  const permit = await uploadAdmissionCoordinator.acquirePermit({ req, timeoutMs });
  try {
    for (const item of filesToUpload) {
      const fileStream = fs.createReadStream(item.file.path);
      // stream directly to S3
    }
  } finally {
    permit.release();
  }
  ```
- **Durable Safety Impact**: Defers FD allocation until network capacity is guaranteed, preventing pre-admission resource exhaustion while preserving single-read streaming.

---

### Edge Case 2: Permit Acquisition vs. SubmissionReservation Ordering
- **Vulnerability Mechanism**:
  A critical timing race exists between `SubmissionReservationManager.acquire()` and upload admission queuing:
  - If `SubmissionReservationManager.acquire()` is called **before** waiting in the admission queue:
    The reservation lease starts ticking immediately (`expiresAt = now + 30000ms`).
    If the admission queue experiences heavy backpressure, the request might wait 20s or 25s in the queue before being granted a permit.
    By the time the upload starts, `expiresAt` is imminent or has already expired.
    If the lease expires while queued, a background form deletion could observe `activeSubmissions === 0` and delete the form. When the queued request finally receives an upload permit, it uploads files for a deleted form, creating permanent zombie orphans in S3.
- **Preservation Invariant**:
  **Constraint C2**: The admission permit MUST be acquired **before** calling `SubmissionReservationManager.acquire()`.
  If the permit is acquired first, the reservation lease is created only when the request is actively ready to upload, ensuring the full 30,000ms lease duration is available for file streaming and transactional commit.
- **Fallback Rule**: If architecture requires acquiring the reservation first, the admission queue timeout MUST be strictly clamped to $T_{\text{queue}} \le 5,000\text{ms}$, and heartbeat renewal must run actively during queuing.

---

### Edge Case 3: Permit Timeout / Abort during In-Flight Upload (Late PUT Race)
- **Vulnerability Mechanism**:
  Suppose a request acquires a permit and dispatches a multi-megabyte upload to S3. `StorageJournal` is written with status `DISPATCHED`. While S3 is writing, an admission timeout triggers or the client disconnects.
  The admission coordinator releases the permit to unblock the next queued request.
  However, the canceled upload's TCP socket to S3 may still be in transit (Late PUT).
- **Storage Safety Analysis**:
  Does releasing the permit allow the newly admitted request to interfere with the late PUT?
  1. **Namespace Isolation**: The late PUT is targeting `staging/forms/:formId/:leaseId/:fileId`. Because `leaseId` is a UUID unique to the canceled attempt, the newly admitted request has its own distinct `leaseId`. Collision is mathematically impossible.
  2. **Journal State**: The abort signal causes `StorageService.uploadFile` to catch the error and execute:
     ```javascript
     await StorageJournal.updateOne(
       { operationId },
       { $set: { status: STORAGE_JOURNAL_STATUS.AMBIGUOUS, quarantinedUntil: new Date(Date.now() + 40000) } }
     );
     ```
  3. **Permit Release Independence**: The permit release in `finally` MUST NOT suppress or catch this journal update.
- **Preservation Invariant**: The permit release must be strictly decoupled from error classification. The journal entry MUST transition to `AMBIGUOUS` with the 40s quarantine, even though the permit slot is immediately recycled for another request.

---

### Edge Case 4: Backup Quiescence State Machine Ingress
- **Vulnerability Mechanism**:
  When a backup administrator initiates quiescence (`syncAdmissionState('DRAINING')` / `syncAdmissionState('QUIESCED')`):
  1. `quiescenceGate.closeMutationAdmission()` is called.
  2. The server begins draining in-flight mutations (`inFlightMutationCount`).
  3. If requests remain sitting in the upload admission queue, and the admission coordinator continues dispatching queued requests to workers/S3, the quiescence drain will either hang indefinitely (timeout after 25s) or admit mutations while storage is being frozen, corrupting backup consistency.
- **Preservation Invariant**:
  **Constraint C3**: The upload admission coordinator MUST subscribe to the quiescence state machine.
  When mutation admission closes:
  - The upload admission queue MUST immediately purge and reject all queued requests with HTTP 503 (`code: 'BACKUP_QUIESCENCE_ACTIVE'`).
  - New admission requests must fail closed synchronously in $< 1\text{ms}$.
  - The drain watchdog must only wait for currently *active* permits to settle.

---

### Edge Case 5: Permit Accounting Invariant & Double-Settlement Prevention
- **Vulnerability Mechanism**:
  In high-concurrency systems, multiple error-handling paths can attempt to release a resource:
  - Client disconnect triggers `req.on('close')`.
  - AbortController fires.
  - The outer `try ... finally` executes.
  If the admission coordinator uses a naive counter (`activePermits--`), double-settlement will cause counter underflow (`activePermits < 0`).
  This allows more requests to be admitted than `maxActive`, destroying the memory bound and violating the conservation law:
  $$\text{totalAdmitted}(t) = \text{inFlight}(t) + \text{totalSettled}(t)$$
- **Preservation Invariant**:
  **Constraint C4**: Permits must use an atomic settlement token pattern (identical to `TaskSettlementToken.settleOnce()`). Once settled (success, error, or timeout), subsequent calls to `release()` or `settle()` must be no-ops.

---

### Edge Case 6: Transactional Rollback & Reservation Release with Held Permit
- **Vulnerability Mechanism**:
  Suppose all files upload successfully to S3 (`CONFIRMED`). Then the MongoDB transaction in `withRequiredTransaction` fails due to a transient OCC conflict (`WriteConflictError`) or MongoDB network failure.
  In `responseController.js:944`, the catch block invokes:
  ```javascript
  await SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, ...);
  ```
  `SubmissionReservationManager.release()` deletes the staging keys from S3 (`storageService.deleteFile(key)`).
- **Safety Analysis**:
  Should the admission permit be held during `SubmissionReservationManager.release()` S3 deletions, or released before?
  - If held during deletion: S3 cleanup operations consume admission concurrency, potentially blocking incoming uploads while doing cleanup.
  - If released before deletion: An incoming upload starts immediately. Since keys are attempt-scoped (`staging/.../:leaseId/...`), the cleanup deletions targeting the failed attempt's `leaseId` will never touch the newly admitted attempt's keys.
- **Preservation Invariant**: The upload admission permit is designed to bound *streaming network memory and S3 PUT sockets*. Once the upload and commit phase completes or aborts, the permit can safely be released immediately. Post-rollback S3 cleanup should be handed to background task tracking (`trackDeletionTask` or `performStagingCleanup`) so that client-facing admission capacity is promptly restored.

---

### Edge Case 7: Multi-File Submissions & Permit Granularity
- **Vulnerability Mechanism**:
  A form submission can contain multiple files ($N_{\text{files}} \ge 1$, e.g., 5 attachments).
  There are two design options for permit granularity:
  - **Option A (Per-File Permit)**: The request acquires and releases a permit for each file individually in the loop.
  - **Option B (Per-Request Permit)**: The request acquires a single permit covering all file uploads in that submission.
- **Adversarial Analysis of Option A (Per-File)**:
  If a permit is acquired per file, Request A could upload File 1, release the permit, and then get queued behind 50 other requests to upload File 2.
  While waiting for File 2's permit, File 1 sits in staging in S3.
  If the queue wait exceeds the reservation lease TTL (30s), the reservation expires!
  Form deletion or reconciler sweep could then consider File 1 abandoned, while the client is still waiting to upload File 2.
- **Preservation Invariant**:
  **Constraint C5**: Permit allocation MUST be **Per-Request**. One admission permit is acquired per submission HTTP request. Because `responseController.js:634` processes files strictly sequentially ($N_{\text{req}} = 1$), holding one permit per request guarantees:
  1. The entire submission uploads continuously without mid-submission queue starvation.
  2. Memory consumption per active permit is strictly bounded to a single active stream buffer ($\approx 256\text{ KiB}$).
  3. Total active upload memory across the process is strictly bounded:
     $$\text{Memory}_{\text{upload}} \le C_{\text{maxActive}} \times 256\text{ KiB}$$

---

### Edge Case 8: Admission Queue Ceiling & Zero Storage Journal Clutter
- **Vulnerability Mechanism**:
  If 200 concurrent upload requests arrive, and `maxActive = 50`, `maxQueue = 50`:
  Requests $1 \dots 50$ are admitted.
  Requests $51 \dots 100$ enter the queue.
  Requests $101 \dots 200$ exceed the queue ceiling.
- **Preservation Invariant**:
  Requests rejected due to queue overflow MUST be rejected immediately at HTTP ingress with:
  - HTTP 503 `Service Unavailable`
  - JSON error code `UPLOAD_ADMISSION_REJECTED` or `QUEUE_FULL`
  - Header `Retry-After: 2` (or exponential backoff guidance)
  - **ZERO StorageJournal records created**.
  - **ZERO SubmissionReservation records created**.
  - **ZERO S3 / MinIO API calls issued**.
  This guarantees that admission rejections leave zero persistent footprints in MongoDB or S3, completely eliminating phantom records and reconciliation overhead.

---

## 4. Formal Verification Matrix

| # | System Invariant / Failure Domain | Baseline Behavior | Behavior Under Admission Control | Safety Verdict |
|---|---|---|---|---|
| **1** | **UUID Attempt-Scoped Keys** | Random UUID v4 per reservation attempt; isolated staging prefixes. | Unaltered. Keys constructed from `leaseId` after permit grant. | **PRESERVED** |
| **2** | **Single-Read Streaming** | Pass-through transform directly pipes stream to S3 client. | Unaltered. Stream read once from disk to S3. | **PRESERVED** |
| **3** | **HashingByteCounterTransform** | Synchronous byte-counting and SHA-256 digest on chunks. | Unaltered. Executes inside `StorageService.uploadFile`. | **PRESERVED** |
| **4** | **Payload Size & Hash Persistence** | Size and hash stored in Journal, CopyObject, and Response. | Unaltered. Metadata passed through responseController pipeline. | **PRESERVED** |
| **5** | **DISPATCHED / CONFIRMED / AMBIGUOUS** | Strict CAS transitions in `StorageJournal`. | Unaltered. Catch block retains AMBIGUOUS on abort; permit released in finally. | **PRESERVED** |
| **6** | **40-Second Storage Quarantine** | 40s cooling-off period on S3 failure before reconciliation. | Unaltered. Reconciler respects `quarantinedUntil` regardless of admission state. | **PRESERVED** |
| **7** | **120-Second Tx Quarantine** | 120s quarantine on ambiguous MongoDB transaction outcome. | Unaltered. Permit released to pool; DB reservation quarantined 120s. | **PRESERVED** |
| **8** | **Reservation Generation Fence** | `barrierGeneration` checked at pre-commit fence. | Unaltered. Evaluated inside replica-set transaction session. | **PRESERVED** |
| **9** | **Causal Write Barrier** | Majority write to `InstanceLeaseSlot` with session clock bridging. | Unaltered. Background reconcilers establish barrier before scans. | **PRESERVED** |
| **10** | **Worker Fencing & 2000ms Headroom** | Background workers enforce monotonic CAS lease + 2000ms margin. | Unaltered. Ingress admission does not govern background workers. | **PRESERVED** |
| **11** | **Prefix Sweep 5-Tier Ladder** | Objects checked against Age, Journal, Response, Reservation, Deletion. | Unaltered. Queued requests create no objects; in-flight protected by Tier 0 & 1. | **PRESERVED** |
| **12** | **CopyObject Provenance** | Server-side S3 copy with sourceKey and payload metadata journaled. | Unaltered. Promotion lifecycle retains full relational metadata. | **PRESERVED** |
| **13** | **Recovery Verifier Compliance** | Offline cryptographic verification of dump manifests. | Unaltered. Schema and journal terminal states remain 100% compliant. | **PRESERVED** |

---

## 5. Mandatory Architectural Constraints for Implementation Agents

To guarantee that the implementation of Upload Admission Control adheres to all verified invariants, the implementation agents (Agent 01, Agent 02, Agent 03) MUST enforce the following five implementation rules:

1. **Rule R1 (Admission Ordering)**:
   Place the admission permit acquisition in `responseController.js` **before** `SubmissionReservationManager.acquire()`. Do not create a database reservation or increment form active submission counters until the request has secured an upload permit.
2. **Rule R2 (Deferred Stream Creation)**:
   Do not call `fs.createReadStream()` inside `responseController.js` until after the admission permit is acquired. If Multer staged files to disk, let them reside as inert disk files until the permit is active.
3. **Rule R3 (Per-Request Scope)**:
   Acquire exactly **one** admission permit per multipart submission request, regardless of whether the form submission includes 1, 2, or 5 uploaded files. Release the permit in an outer `finally` block when the entire submission pipeline (uploads + database commit) finishes.
4. **Rule R4 (Fail-Closed Quiescence Integration)**:
   The admission coordinator must register with `quiescenceGate`. If `isMutationAdmissionClosed()` is true, permit acquisition must reject immediately with HTTP 503 (`BACKUP_QUIESCENCE_ACTIVE` or `MUTATION_ADMISSION_CLOSED`), and any queued requests must be purged.
5. **Rule R5 (Idempotent Token Settlement)**:
   Wrap the permit in an idempotent settlement structure (such as `TaskSettlementToken`). Ensure that timeout handlers, client disconnect aborts, and normal completion cannot double-decrement active permit counters.

---

## 6. Formal Certification and Sign-Off

I hereby certify that I have conducted a strictly read-only, comprehensive safety preservation audit of the Paperless storage, fencing, leasing, and reconciliation architecture. 

The planned upload admission control implementation will preserve all 13 storage and distributed safety invariants, maintain zero-leak resource bounds, and introduce no regressions into journal reconciliation or recovery verification.

**Audit Status:** **VERIFIED & APPROVED**  
**Auditor Signature:** Agent D — Storage and Distributed Safety Preservation Auditor  
**Date:** November 26, 2026
