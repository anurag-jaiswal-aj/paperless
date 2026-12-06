# Phase 2D.1K.14.1.7.6.2: Deliverable 11 — Late Remote PUT Race Analysis

## 1. Mandatory Race Scenario Analysis

The audit formally analyzed the distributed race sequence:
1. **Step 1**: Worker A initiates a remote S3 `PutObjectCommand`.
2. **Step 2**: Worker A experiences a network partition or local request timeout (`S3_UPLOAD_TIMEOUT_MS = 30000ms`).
3. **Step 3**: `StorageService` catches the timeout and transitions the journal record to `status: AMBIGUOUS` with `quarantinedUntil = now() + 40000ms`.
4. **Step 4**: The 40-second quarantine elapses. `StorageReconciliationService` investigates the record.
5. **Step 5**: The reconciler issues an S3 `HeadObject` probe and receives `404 Not Found` (because the delayed PUT packet has not reached or finished flushing to S3).
6. **Step 6**: The reconciler verifies with primary majority read concern that no committed `Response` and no active `SubmissionReservation` exists.
7. **Step 7**: The reconciler executes a prophylactic delete on S3 and transitions the journal record to `status: COMPENSATED`.
8. **Step 8**: The delayed remote PUT packet finally arrives at S3 and flushes, creating an object at `stagingKey`.

---

## 2. Formal Safety Assessment

### Question 1: Can this race corrupt or delete valid data?
**NO.**
- **Reason**: The late PUT writes to an attempt-scoped `stagingKey` containing a random UUID (`staging/forms/:formId/:leaseId/:fileId.:ext`).
- It does **not** write to the canonical response namespace (`forms/:formId/responses/:fileId.:ext`).
- Any user retry acquires a fresh `leaseId` and distinct UUID staging key.
- Because staging keys are immutable and disjoint across attempts, the late-arriving object cannot overwrite, corrupt, or truncate any valid or committed user response attachment.

### Question 2: Can the late-created object become an untracked, permanent orphan?
**NO.**
- **Reason**: The autonomous `PrefixSweepService` continuously paginates across the entire `staging/` S3 prefix using durable restart-safe cursor checkpoints (`sweep_checkpoints`).
- When the sweep cursor visits the late object:
  - **Tier 0 Check**: If the object was created $< 60\text{ seconds}$ ago, it is classified as `TOO_YOUNG_IN_FLIGHT` and skipped.
  - **Mature Pass**: Once the object is $\ge 60\text{ seconds}$ old, the sweep verifies that the journal record is `COMPENSATED` (not active), no active reservation exists, and no committed response references it.
  - **Eventual Purge**: The mature unreferenced orphan is safely deleted from S3 under worker lease fencing.
- Eventual consistency and total orphan cleanup are mathematically guaranteed.
