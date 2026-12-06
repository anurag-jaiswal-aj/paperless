# Deliverable 3: `production_call_graph_inventory.md`
# Full Production Call Graph Inventory (Phase 2D.1K.14.1.7.2)

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Submission Publication & Fencing Call Graph

```
POST /api/forms/:formId/responses
  │
  ├── 1. preValidateSubmissionForm (middleware)
  │
  ├── 2. SubmissionReservationManager.acquire(formId)
  │     ├── withRequiredTransaction({ partitionKey: formId })
  │     │     ├── computeDesignatedSlotId(formId) -> slot_k
  │     │     └── verifyFence(session, { slotId: slot_k })
  │     │           └── InstanceLeaseSlot.updateOne({ _id: slot_k }, { $inc: { fenceEpoch: 1 } })
  │     └── returns { leaseId, fenceToken, barrierGeneration: 0, expiresAt }
  │
  ├── 3. S3 Staging Uploads: S3StorageProvider.uploadFile -> staging/forms/:formId/:leaseId/:fileId
  │     └── StorageJournal.create({ type: PUT_OBJECT, status: CONFIRMED })
  │
  ├── 4. S3 File Promotions: StorageService.copyFile(stagingKey, finalKey, { payloadSize, payloadHash, responseId })
  │     ├── assertStorageMutationAllowed()
  │     ├── StorageJournal.create({ type: COPY_OBJECT, status: DISPATCHED, payloadSize, payloadHash, responseId })
  │     ├── s3Provider.copyFile() -> S3 CopyObject API
  │     └── StorageJournal.updateOne({ status: CONFIRMED }) [Throws on failure; no swallowing]
  │
  ├── 5. Publication Transaction: withRequiredTransaction({ partitionKey: formId })
  │     ├── verifyFence(session, { slotId: slot_k }) -> InstanceLeaseSlot.updateOne()
  │     ├── Form.findOneAndUpdate(lockedForm, { $inc: { lifecycleVersion: 1 } })
  │     ├── SubmissionReservationManager.markCommitting(leaseId, fenceToken, session, ttl, expectedGeneration)
  │     │     └── SubmissionReservation.findOneAndUpdate(
  │     │           { leaseId, fenceToken, status: 'active', barrierGeneration: expectedGeneration },
  │     │           { $set: { status: 'committing' }, $inc: { barrierGeneration: 1 } }
  │     │         ) -> Throws 409 Conflict if barrierGeneration mismatch
  │     ├── Response.create([docData], { session })
  │     ├── SubmissionReservationManager.finalize(leaseId, fenceToken, session, formId, stagedKeys)
  │     └── StorageJournal.commitInTransaction(promotedFinalKeys, { responseId, formId, session, vacuumAt: null })
  │           └── Asserts commitRes.matchedCount === promotedFinalKeys.length (Throws 500 on mismatch)
  │
  ├── 6. Post-Commit Asynchronous Tasks:
  │     └── SubmissionReservationManager.performStagingCleanup(leaseId, formId)
  │           └── StorageService.deleteFile(stagingKey)
  │
  └── 7. Error & Ambiguity Handling:
        ├── isUnknownTransactionCommitResult(err)
        │     ├── Checks: MongoOperationTimeoutError, MongoNetworkTimeoutError, MongoWriteConcernError, 64, ECONNABORTED
        │     └── If Ambiguous:
        │           ├── Disarm destructive rollback (hasSubmissionReservation = false)
        │           ├── armAmbiguousCommitQuarantine(leaseId, fenceToken, formId) -> 40s quarantine
        │           └── Returns HTTP 503 { TRANSACTION_COMMIT_AMBIGUOUS, retryable: true, idempotencyKey, leaseId, publicationAttemptId }
        └── Confirmed Abort:
              └── SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, targetFormId)
```

---

## 2. Background Reconciler & Causal Barrier Call Graph

```
ReconciliationScheduler.runBatch() (every 30s)
  │
  ├── 1. Quiescence check: shouldPauseWorker()
  │
  ├── 2. CausalBarrierService.establishCausalBarrier({ role, workerId, incarnationId, epoch })
  │     ├── mongoose.startSession({ causalConsistency: true }) [Fails closed if start fails]
  │     ├── InstanceLeaseSlot.updateMany({}, { $set: { lastTouchAt }, $inc: { fenceEpoch: 1 } }, { w: majority, j: true })
  │     ├── AppWorker.updateOne({ role }, { $set: { lastBarrierId, lastBarrierAt } })
  │     └── Returns barrierContext { barrierId, operationTime, clusterTime, majorityAcked: true, session }
  │
  ├── 3. StorageReconciliationService.reconcileBatch({ barrierContext })
  │     ├── StorageJournal.find({ status: { $in: [AMBIGUOUS, RECONCILING, DISPATCHED] } }).setOptions(readOpts)
  │     └── For each candidate:
  │           ├── Dual-HEAD Probe 1: S3 headObject()
  │           │     ├── If 404 & expired quarantine:
  │           │     │     ├── Check ownership: StorageJournal.exists().setOptions(readQueryOptions)
  │           │     │     ├── StorageService.deleteFile() (Prophylactic S3 delete)
  │           │     │     └── StorageJournal.markCompensated(opId, epoch, { vacuumHours: null }) [Retains evidence]
  │           │     └── If 200 OK:
  │           │           ├── Dual-HEAD Probe 2: S3 headObject()
  │           │           ├── Tier 1: Response.exists().setOptions(readQueryOptions) -> Confirm if committed
  │           │           ├── Tier 2: SubmissionReservation.findOne({ ... active or quarantined ... }).setOptions(readQueryOptions)
  │           │           │     └── If in progress: extend quarantine
  │           │           └── Tier 3: Unreferenced orphan: deleteFile() & markCompensated()
  │
  └── 4. Finally:
        └── barrierContext.session.endSession() [ZERO SESSION LEAKS]
```

---

## 3. Prefix Sweeper Call Graph

```
PrefixSweepService.runSweepCycle() (Periodic)
  │
  ├── 1. CausalBarrierService.establishCausalBarrier({ role: 'prefix_sweeper' })
  │     └── Advances session.operationTime via InstanceLeaseSlot majority write
  │
  ├── 2. For each prefix:
  │     └── sweepPrefix(prefix, { barrierContext })
  │           ├── S3 listObjectsV2()
  │           └── classifyCandidate(key, metadata, { barrierContext }):
  │                 ├── Tier 0: Age barrier (< 60s -> not orphan)
  │                 ├── Tier 1: StorageJournal.findOne({ destinationKey }).setOptions(readOpts)
  │                 ├── Tier 2: Response.exists({ 'answers.value.key': key }).setOptions(readOpts)
  │                 ├── Tier 3: SubmissionReservation.exists({ $and: [keyMatch, { active OR quarantined }] }).setOptions(readOpts)
  │                 ├── Tier 4: DeletionCleanupJob.countDocuments().setOptions(readOpts)
  │                 └── Tier 5: True orphan -> S3 deleteFile(key)
  │
  └── 3. Finally:
        └── barrierContext.session.endSession()
```
