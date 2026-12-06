# Deliverable 7: `storage_mutation_inventory.md`
# Domain 4: All Storage Mutation Pathways & Journal Coverage

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Storage Mutation Ingress Points

Every S3 storage mutation in the application passes through strictly audited pathways:

| Operation Type | Initiating Function | Target S3 Key | Journaling Mechanism | Confirmation Assertion |
|---|---|---|---|---|
| **PUT_OBJECT (Staging)** | `StorageService.uploadFile` | `staging/forms/:formId/:leaseId/:fileId` | `StorageJournal.create({ status: CONFIRMED })` | Pre-publication staging journal record created synchronously. |
| **COPY_OBJECT (Promotion)** | `StorageService.copyFile` | `forms/:formId/responses/:fileId` | `StorageJournal.create({ status: DISPATCHED })` -> `s3Provider.copyFile()` -> `StorageJournal.updateOne({ status: CONFIRMED })` | Fails closed: update error throws immediately; metadata (`payloadSize`, `payloadHash`, `responseId`) recorded. |
| **TRANSACTIONAL_COMMIT** | `StorageJournal.commitInTransaction` | `forms/:formId/responses/:fileId` | Atomic update: `status: COMMITTED`, `vacuumAt: null` | `responseController.js` asserts `commitRes.matchedCount === promotedFinalKeys.length`. Throws 500 on mismatch. |
| **DELETE_OBJECT (Staging Cleanup)** | `SubmissionReservationManager.performStagingCleanup` | `staging/forms/:formId/:leaseId/:fileId` | `StorageService.deleteFile(stagingKey)` | Intermediate upload buffers purged post-commit with CAS leasing. |
| **DELETE_OBJECT (Reconciler 404 Prophylactic)** | `StorageReconciliationService.reconcileUploadOrCopy` | `forms/:formId/...` | Dual-HEAD 404 -> `StorageService.deleteFile()` -> `markCompensated({ vacuumHours: null })` | Evidence retained permanently; zero-hour instant deletion eliminated. |
| **DELETE_OBJECT (Orphan Purge)** | `PrefixSweepService.sweepPrefix` | Unreferenced mature S3 keys | 5-Tier classification ladder -> `StorageService.deleteFile()` | Preceded by Causal Write Fence barrier; all checks majority-read. |
| **DELETE_OBJECTS (Cascade Cleanup)** | `formController.js:runDeletionCycle` | `forms/:formId/...` | Batched S3 delete via `deletioncleanupjobs` | Quarantined reservations protected from premature deletion. |

---

## 2. Zero-Bypass Guarantee

No code pathway in the entire repository issues direct S3 `PutObject`, `CopyObject`, or `DeleteObject` calls bypassing `assertStorageMutationAllowed()` or `StorageJournal` tracking.
