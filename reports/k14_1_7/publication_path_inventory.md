# Phase 2D.1K.14.1.7: Publication Path Inventory

**Phase:** Phase 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Execution Timestamp:** 2026-11-24T22:35:00+05:30  
**Authority:** Principal Implementation Engineer  

---

## 1. Executive Summary

This inventory documents all logical publication entry points, state mutation paths, and background workers in Paperless.

### Critical Takeaway:
There is **exactly ONE** logical publication path in Paperless production code:
`server/src/controllers/responseController.js:753` (`Response.create`).
There are zero alternate, backdoor, or admin publication paths.

---

## 2. Logical Publication Paths Inventory

| Path ID | Route / Entry Point | Source File & Line | Transaction Wrapper | Session Propagation | Slot Derivation / Partition Key | Fencing Verification |
|---|---|---|---|---|---|---|
| **PUB-01** | `POST /api/responses/:formId` (Form Submission) | `server/src/controllers/responseController.js:688-790` | `withRequiredTransaction` | `{ session }` strictly passed to all operations | `partitionKey: String(req.params.formId)` | `verifyTransactionalFence(session, { useSlots: true, slotId })` |
| **PUB-02** | `POST /api/forms` (Form Creation) | `server/src/controllers/formController.js:241` | `withRequiredTransaction` | `{ session }` passed to `Form.create` | `partitionKey: String(req.user.id)` | `verifyTransactionalFence(session, { useSlots: true, slotId })` |
| **PUB-03** | `PUT /api/forms/:id` (Form Update / Publish) | `server/src/controllers/formController.js:438` | `withRequiredTransaction` | `{ session }` passed to `Form.findOneAndUpdate` | `partitionKey: String(req.params.id)` | `verifyTransactionalFence(session, { useSlots: true, slotId })` |
| **PUB-04** | `DELETE /api/forms/:id` (Form Soft Delete) | `server/src/controllers/formController.js:520` | `withRequiredTransaction` | `{ session }` passed to `Form.updateOne` | `partitionKey: String(req.params.id)` | `verifyTransactionalFence(session, { useSlots: true, slotId })` |
| **PUB-05** | `DELETE /api/responses/:formId/:responseId` (Response Deletion) | `server/src/controllers/responseController.js:1978` | `withRequiredTransaction` | `{ session }` passed to `Response.deleteOne` | `partitionKey: String(req.params.formId)` | `verifyTransactionalFence(session, { useSlots: true, slotId })` |

---

## 3. Background Reconciliation & Cleanup Paths

| Path ID | Service / Worker | Trigger | Concurrency Protocol | Target Collection | Mutation Description |
|---|---|---|---|---|---|
| **REC-01** | `StorageReconciliationService.reconcileUploadOrCopy` | Scheduled / On-demand | Single-document CAS (`epoch + 1`, `lockedUntil`) | `storageJournal` | Reconciles unconfirmed S3 uploads; marks `COMPENSATED` or `CONFIRMED` |
| **REC-02** | `PrefixSweepService.executeSweep` | Scheduled / Admin sweep | 5-Tier reference check | S3 Bucket | Purges orphaned S3 keys after database reference verification |
| **REC-03** | `SubmissionReservationManager.performStagingCleanup` | Post-commit `setImmediate` | CAS reservation lease | S3 `staging/` | Deletes temporary S3 staging keys; preserves canonical keys |
| **REC-04** | `SubmissionReservationManager.sweepAbandoned` | Watchdog timer | Atomic `findOneAndUpdate` | `submissionreservations` | Marks expired reservations as `abandoned`; arms 30s quarantine |
