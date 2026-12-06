# Paperless Phase 2D.1K.14.1.4: Critical Recovery and Quiescence Remediation
## Implementation Plan & Architectural Strategy

**Date:** 2026-11-24  
**Author:** Principal Software Architect & Reliability Engineering Lead  
**Status:** IMPLEMENTED & VERIFIED  
**Phase Baseline HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Target Milestone:** Formal closure of K.14.1.3 Independent Audit findings (`AUD-K14.1.3-01` through `AUD-K14.1.3-08`)

---

## 1. Executive Summary & Problem Formulation

The independent audit of Phase 2D.1K.14.1.2 (documented in `reports/k14_1_3_audit/`) formally issued a verdict of **REJECTED**. The audit proved that while K.14.1.2 satisfied synthetic happy-path scenarios, its implementation contained critical safety vulnerabilities, state machine deadlocks, false-positive admission gates, and unverified edge cases:

1. **AUD-K14.1.3-01 (Quiescence Drain Deadlock & Storage Mutation Coverage Gaps):**
   - The quiescence drain check blocked infinitely on any `StorageJournal` record in `CONFIRMED` status, even when marked with 7-day TTL (`vacuumAt`), preventing drain completion for legitimate deletions.
   - Storage mutations in `StorageService` (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) were not tracked via `trackStorageOperation`, permitting race conditions with the drain phase.
   - Background workers (`prefixSweepService`, `storageReconciliationService`) bypassed `StorageService` barriers by calling `s3Provider` directly.
   - `StorageService` did not assert that mutation admission was open, that the instance deployment lease was valid, or that quiescence was inactive.
2. **AUD-K14.1.3-02 (False Positives via Incomplete Two-Way Reconciliation & Scope):**
   - `recoveryVerifier.js` Stage D did not enforce two-way reconciliation by default, allowing untracked or rogue S3 inventory objects to pass undetected.
   - StorageJournals referencing null or foreign S3 buckets were not rejected.
3. **AUD-K14.1.3-03 (Journal Causality & Completion Ordering Ambiguity):**
   - Sort comparator favored `createdAt` over `updatedAt`, subverting real-world completion order when operations updated asynchronously.
   - Conflicting operations (both opposing types and same-type overwrites) with identical or indeterminate timestamps did not fail closed, risking non-deterministic restore states.
4. **AUD-K14.1.3-04 (CopyObject Verification Bypassed Integrity Checks on Null Metadata):**
   - When `payloadSize` and `payloadHash` were omitted/null on `CopyObject`, the verifier waived integrity checks completely without inspecting source object existence or sizes.
5. **AUD-K14.1.3-05 (CONFIRMED PutObject Admitted into Recovery Sets):**
   - Stage C admitted `CONFIRMED` as a valid terminal status for addition operations (`PutObject`, `MultipartUpload`), even though `CONFIRMED` additions in Paperless signify uncommitted/unpromoted staged files.
6. **AUD-K14.1.3-06 (Instance Lease Concurrency & Quiescence Reconciliation):**
   - `releaseInstanceLease` in `instanceLeaseService.js` failed to release `BackupLease` in a single multi-document transaction, swallowed lease release errors, and reset expired leases to `RELEASED` immediately, bypassing the critical 30-second WiredTiger quarantine cooldown.
   - `recoveryVerifier.js` Stage C unconditionally failed backups with active instances even when capturing verified online quiescence snapshots.
7. **AUD-K14.1.3-07 (Filesystem Security TOCTOU Race & Symlink Bypass):**
   - `assertSafePath` and `readArtifactFd` in `recoveryVerifier.js` were vulnerable to symlink swaps between resolution and opening because `O_NOFOLLOW` was omitted and pre-flight `existsSync` was employed.
   - Concurrent artifact modification after `statSync` was not detected.
8. **AUD-K14.1.3-08 (Test Suite Defects & False Verification Evidence):**
   - Test suites in K.14.1.2 asserted that invalid recovery sets (e.g., null-metadata CopyObject without source keys) PASSED, certifying insecure code paths.

---

## 2. Remediation Strategy & Workstream Breakdown

The remediation is organized into four core architectural workstreams:

```mermaid
flowchart TD
    WS1["Workstream 1: Quiescence & Storage Mutation Lifecycles<br/>(AUD-K14.1.3-01)"]
    WS2["Workstream 2: Journal Causality & State Transition Matrix<br/>(AUD-K14.1.3-03, 04, 05)"]
    WS3["Workstream 3: Instance Lease & Quiescence Reconciliation<br/>(AUD-K14.1.3-06)"]
    WS4["Workstream 4: Recovery Verifier Hardening & Filesystem Security<br/>(AUD-K14.1.3-02, 07, 08)"]

    WS1 --> INT["Integrated Production Runtime"]
    WS2 --> INT
    WS3 --> INT
    WS4 --> INT

    INT --> TEST["Adversarial Test Suite & 9-Suite Full Regression (225 tests)"]
```

### Workstream 1: Quiescence & Storage Mutation Lifecycle
1. **Quiescence Drain Query Bifurcation (`quiescenceService.js`):**
   - Explicitly separate addition and deletion operations.
   - Deletions in `CONFIRMED` status with `vacuumAt != null` (scheduled for 7-day TTL cleanup) represent completed mutations and MUST NOT block quiescence drain.
   - Additions in `CONFIRMED` status (uncommitted staging uploads) or any additions/deletions with `vacuumAt == null` strictly block drain.
2. **Storage Mutation Gate & In-Flight Tracking (`StorageService.js`):**
   - Add `assertStorageMutationAllowed(options)`: checks `isMutationAdmissionClosed()`, `!isInstanceLeaseValid()`, and `isQuiescenceActive()`.
   - Wrap all mutation methods (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) inside `trackStorageOperation(...)`.
3. **Background Worker Barrier Protection:**
   - In `prefixSweepService.js` and `storageReconciliationService.js`, verify `assertStorageMutationAllowed(options)` and wrap all remote mutations in `trackStorageOperation(...)`.
   - In `storageReconciliationService.js`, abort orphan compensation and re-quarantine to `AMBIGUOUS` with future timestamp if remote S3 delete fails.

### Workstream 2: Journal Semantics, Causality & Terminal States
1. **Terminal Status Bifurcation:**
   - Terminal additions: `{ COMMITTED, COMPENSATED, ABANDONED }`. (`CONFIRMED` is strictly non-terminal for additions!).
   - Terminal deletions: `{ CONFIRMED, COMMITTED, COMPENSATED, ABANDONED }`.
2. **Causality & Timestamp Ordering:**
   - Chronological sorting prioritizes completion timestamp: `updatedAt || createdAt`.
   - Secondary tie-breakers: `_id` comparison and arrival index.
   - Ambiguity detection: Detect conflicting operations (opposing types or same-type overwrites) on the same key with identical or indeterminate timestamps; fail closed with `CAUSAL_ORDERING_AMBIGUOUS` (status `BLOCKED`).
3. **CopyObject Relational Verification:**
   - If `payloadSize` and `payloadHash` are missing on `CopyObject`, look up `sourceKey` in the recovery inventory.
   - Assert source key presence and verify size/hash match between source and destination. If neither metadata nor source object evidence is present, fail closed (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` or `JOURNAL_PAYLOAD_SIZE_MISMATCH`).

### Workstream 3: Instance Lease & Quiescence Reconciliation
1. **Transactional Lease Release (`instanceLeaseService.js`):**
   - Execute lease release within a multi-document MongoDB transaction where supported.
   - If an instance lease is expired at release time (`expiresAt <= now`), retain `status: ACTIVE` with past `expiresAt`. Standby nodes observing this lease are strictly forced to respect the 30-second WiredTiger storage engine commit quarantine cooldown before acquiring leadership.
   - Do not swallow errors when resetting `BackupLease`.
2. **Active Instance Reconciliation in Recovery Verifier:**
   - Cold offline capture: Manifest omits `activeInstanceId` or declares `null`. Any active instance in `BackupLease` fails closed with `ACTIVE_INSTANCE_DETECTED`.
   - Online quiescence snapshot: Manifest declares `quiescence.activeInstanceId = <id>`. If `BackupLease.activeInstanceId` matches `<id>` AND online quiescence barriers hold (`status == QUIESCED`, `admissionFreeze == true`, `storageFreeze == true`, `storageLocked == true`), admit the set. Any discrepancy fails closed with `ACTIVE_INSTANCE_DETECTED`.

### Workstream 4: Filesystem Security & Adversarial Test Coverage
1. **Symlink Defense & Atomic Inode Descriptors:**
   - Implement `lstatSync` validation to reject leaf symlinks (`SYMLINK_ESCAPE_DETECTED`).
   - Add `O_NOFOLLOW` flag to `openSync` to prevent symlink traversal at open time.
   - Enforce post-read file descriptor validation: compare `fstatSync(fd).size` against pre-read `stat.size`. Mismatches (e.g. concurrent appends) fail closed with `UNREADABLE_ARTIFACT`.
2. **Scope & Two-Way Reconciliation:**
   - Require exact bucket matching against `manifest.storage.bucket`. Foreign/null buckets fail closed with `UNEXPECTED_STORAGE_BUCKET`.
   - Default `enforceTwoWayReconciliation = true`. Unjournaled inventory objects fail closed with `UNJOURNALED_OBJECT_DETECTED`.
3. **Exhaustive Adversarial Test Suite:**
   - Expand `server/src/utils/recoveryVerifier.test.js` from 56 to 69 test cases.
   - Verify all 12 critical adversarial test cases derived from K.14.1.3 audit findings.
