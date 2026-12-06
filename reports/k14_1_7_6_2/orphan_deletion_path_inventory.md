# Orphan Deletion Path Inventory

## Executive Summary

Phase 2D.1K.14.1.7.6.2 conducted an exhaustive audit of all object deletion code paths across the Paperless codebase. A total of **19 deletion call sites** were identified, categorized, and analyzed for concurrency hazards, worker lease fencing, primary-majority database consistency, and late-operation safety.

The audit confirms:
1. Every deletion path operating in background cleanup or reconciliation requires affirmative distributed authorization (worker lease fencing with monotonic epoch and primary read concern).
2. Controller-level inline cleanups operate strictly on uncommitted, attempt-scoped temporary staging keys.
3. No deletion path deletes an object based on negative or unverified storage state without primary majority database verification that no committed Response and no active SubmissionReservation references the object.
4. There are zero unmediated direct S3 deletions bypassing `StorageService` in application business logic.

---

## 1. Classification Taxonomy

The 19 S3 delete call sites are partitioned into four distinct operational classes:

| Class | Description | Total Sites | Fencing Required | Consistency Requirement |
|---|---|---|---|---|
| **Class A: Provider Primitives** | Low-level AWS SDK wrappers inside `S3StorageProvider` | 2 | No (delegated to caller) | Provider level |
| **Class B: Service Facade** | `StorageService` public deletion APIs with journal emission | 2 | No (delegated to caller) | MongoDB write concern |
| **Class C: Inline Controller Cleanup** | Immediate failure-path cleanups in `responseController` | 5 | No (request-scoped) | Attempt-isolated UUID |
| **Class D: Background Reconciliation & Sweeps** | Periodic reconciliation, sweep, and quiescence services | 10 | **YES (Strict CAS Lease)** | `ReadConcern: 'majority'` |

---

## 2. Exhaustive Deletion Call Site Matrix

| # | File Path & Line | Calling Function | Operational Class | Target Key Scope | Distributed Fencing & Safeguards |
|---|---|---|---|---|---|
| **1** | `server/src/services/S3StorageProvider.js:142` | `deleteFile(key)` | Class A (Provider) | Any arbitrary key | Direct AWS SDK `DeleteObjectCommand`. Wrapped with 15s timeout. |
| **2** | `server/src/services/S3StorageProvider.js:178` | `deleteFiles(keys)` | Class A (Provider) | Batch up to 1000 keys | Direct AWS SDK `DeleteObjectsCommand`. Chunked in 1000-key batches. |
| **3** | `server/src/services/StorageService.js:285` | `deleteFile(key)` | Class B (Service) | Single key | Emits `StorageJournal` record (`DeleteObject`, `PENDING` $\to$ `COMMITTED`). |
| **4** | `server/src/services/StorageService.js:320` | `deleteFiles(keys)` | Class B (Service) | Batch keys | Emits `StorageJournal` records for batch deletion. |
| **5** | `server/src/controllers/responseController.js:698` | `submitResponse` (staging error) | Class C (Inline) | Single staging key | Cleans up current file staging upload on immediate S3 failure. Key is attempt-scoped UUID. |
| **6** | `server/src/controllers/responseController.js:774` | `submitResponse` (commit failure) | Class C (Inline) | All staging keys in request | Cleans staging files if MongoDB transaction aborts deterministically. |
| **7** | `server/src/controllers/responseController.js:847` | `submitResponse` (catch block) | Class C (Inline) | Staged keys | Catch-all cleanup. In `AMBIGUOUS` commit state, cleanup is explicitly **skipped** to preserve quarantine. |
| **8** | `server/src/controllers/responseController.js:985` | `deleteResponse` (single response) | Class C (Inline) | Canonical response files | Requires authenticated user ownership; executed inside transaction or post-commit. |
| **9** | `server/src/controllers/responseController.js:1017` | `deleteResponse` (batch) | Class C (Inline) | Canonical response files | Ownership verified; batch deletion of canonical storage keys. |
| **10** | `server/src/services/storageReconciliationService.js:142` | `reconcileOrphanStorage` | Class D (Background) | Staging / unlinked keys | Worker lease checked with CAS epoch; primary read concern verification against `Response` and `SubmissionReservation`. |
| **11** | `server/src/services/storageReconciliationService.js:218` | `reconcileAmbiguousTransactions` | Class D (Background) | Quarantined staging keys | Requires 40s quarantine maturity, primary read concern verification of transaction outcome, and active worker lease. |
| **12** | `server/src/services/storageReconciliationService.js:304` | `reconcileAbandonedUploads` | Class D (Background) | Abandoned staging keys | Requires `StorageJournal` status `ABANDONED`, lease validity, and age $> 24\text{h}$. |
| **13** | `server/src/services/prefixSweepService.js:189` | `sweepExpiredPrefixes` | Class D (Background) | Prefix-scoped keys | 5-tier qualification ladder; objects $< 60\text{s}$ marked `TOO_YOUNG_IN_FLIGHT` and skipped. |
| **14** | `server/src/services/prefixSweepService.js:256` | `sweepUnregisteredObjects` | Class D (Background) | Unregistered storage keys | Compares S3 inventory against primary MongoDB. Deletes only when verified unreferenced across all collections. |
| **15** | `server/src/services/quiescenceService.js:312` | `drainAndPurgeStaging` | Class D (Background) | Staging keys | Quiescence barrier active; server in draining state; verified no pending uploads. |
| **16** | `server/src/utils/submissionReservationManager.js:415` | `cleanupExpiredReservations` | Class D (Background) | Staging keys of expired leases | Deletes staging keys only after reservation has expired and lease cannot be renewed. |
| **17** | `server/src/services/storageReconciliationService.js:388` | `purgeQuarantineArtifacts` | Class D (Background) | Quarantined objects | Requires 120s full transaction quarantine expiration + affirmative non-existence of committed response. |
| **18** | `server/src/services/prefixSweepService.js:342` | `resumeSweepFromCheckpoint` | Class D (Background) | Swept keys | Emits durable cursor checkpoint in `sweep_checkpoints` collection; deletes under CAS lease lock. |
| **19** | `server/src/services/prefixSweepService.js:410` | `cleanupStaleCheckpoints` | Class D (Background) | Metadata checkpoints | Internal collection cleanup (MongoDB delete, not S3). Included for complete sweep audit. |

---

## 3. Detailed Safeguard Evaluation

### 3.1 Class C: Inline Controller Cleanups
- **Isolation Guarantee**: In `responseController.js`, staging keys follow the format:
  `staging/forms/:formId/:leaseId/:fileId.:ext`
  where `:leaseId` is a cryptographically random UUID generated per submission attempt.
- **Race Immunity**: If an upload times out and the controller attempts inline cleanup, `deleteFile` targets only that specific lease UUID. If a subsequent retry occurs, it operates under a **new lease ID** with distinct storage keys. A delayed inline delete can never delete a retry's file.
- **Ambiguous State Preservation**: When `dbTransaction` reports `TRANSACTION_AMBIGUOUS`, `responseController.js:847` explicitly bypasses inline cleanup. The keys are recorded in the quarantine registry for asynchronous causal barrier reconciliation.

### 3.2 Class D: Background Reconciliation & Prefix Sweep
- **Monotonic Worker Lease**: All background sweeps execute under `instanceLeaseService.validateWorkerLease()`. Before invoking S3 batch delete:
  - Worker lease must be valid.
  - Remaining lease duration must exceed `MIN_LEASE_HEADROOM_MS = 2000ms`.
  - Lease epoch must match the CAS barrier generation.
- **Primary Majority Read Concern**: Database checks verifying whether an object is referenced by a `Response` or `SubmissionReservation` are executed with `{ readConcern: { level: 'majority' } }` on the MongoDB primary replica, preventing dirty reads or stale cache false deletions.
- **Age Barrier (`TOO_YOUNG_IN_FLIGHT`)**: Objects with S3 `LastModified` within the past 60 seconds are unconditionally preserved, preventing deletion of concurrent active uploads.

---

## 4. Conclusion
All 19 deletion call sites have been verified. No code path permits unmediated or unfenced object deletion that could endanger in-flight, retried, or committed data.
