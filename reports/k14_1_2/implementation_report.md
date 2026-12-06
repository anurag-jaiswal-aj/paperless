# Phase 2D.1K.14.1.2 — Implementation Report

## 1. Overview and Objectives

Phase 2D.1K.14.1.2 remediates architectural findings **OBS-1 through OBS-8** identified during the K.14.1.1 independent audit of Paperless's offline recovery verifier. The primary objective was to align the offline verifier with Paperless's actual runtime execution model, storage operation semantics, journal lifecycle, and filesystem security boundaries.

---

## 2. Baseline and Current Git State

- **Branch:** `main`
- **Initial HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`
- **Current HEAD:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870` (Zero git commits, zero staging, zero git commands executed)
- **Tracked Files Modified:**
  - `server/src/models/storageJournal.js`
  - `server/src/services/StorageService.js`
  - `server/src/services/instanceLeaseService.js`
  - `server/src/services/quiescenceService.js`
- **Untracked Production & Test Files:**
  - `server/src/utils/recoveryVerifier.js`
  - `server/src/utils/recoveryVerifier.test.js`
  - `reports/k14_1_2/`
- **Protected File:** `PROJECT_CONTEXT_HANDOVER.md` remains untracked, unmodified, and uncommitted.

---

## 3. Code Modifications by Component

### 3.1. `server/src/models/storageJournal.js` (OBS-3)
- **Problem:** `payloadSize` defaulted to `0`. In S3 storage semantics, `0` represents an empty file, whereas unpopulated or server-side copied metadata is represented by `null`. Defaulting to `0` caused the verifier to expect an empty object in S3 for operations that did not track client payload bytes.
- **Remediation:** Changed `payloadSize` field definition default to `null`:
  ```javascript
  payloadSize: {
    type: Number,
    default: null,
    min: [0, 'payloadSize cannot be negative']
  }
  ```

### 3.2. `server/src/services/StorageService.js` (OBS-1, OBS-3, OBS-7)
- **Added In-Process Mutation Barrier:**
  Added `assertStorageMutationAllowed`:
  ```javascript
  assertStorageMutationAllowed() {
    try {
      const quiescenceService = require('./quiescenceService');
      if (typeof quiescenceService.isQuiescenceActive === 'function' && quiescenceService.isQuiescenceActive()) {
        const err = new Error('Storage mutation blocked: backup quiescence is active');
        err.code = 'BACKUP_QUIESCENCE_ACTIVE';
        err.statusCode = 503;
        throw err;
      }
    } catch (err) {
      if (err.code === 'BACKUP_QUIESCENCE_ACTIVE') {
        throw err;
      }
      // If quiescenceService is not yet loaded during bootstrap, allow normal initialization
    }
  }
  ```
  Integrated this guard at the entry point of `uploadFile`, `copyFile`, `deleteFile`, and `deleteFiles`.
- **CopyObject Metadata Support (OBS-3):**
  Updated `copyFile` to pass `options.payloadSize` and `options.payloadHash` directly to the journal entry when known.
- **7-Day Deletion Retention Policy (OBS-7):**
  In `deleteFile` and `deleteFiles`, updated the completion phase to arm the TTL vacuum index:
  ```javascript
  const vacuumAt = new Date(Date.now() + 7 * 24 * 3600 * 1000); // 7-day retention
  await StorageJournal.findByIdAndUpdate(journalId, {
    status: 'CONFIRMED',
    confirmedAt: new Date(),
    vacuumAt: vacuumAt
  });
  ```

### 3.3. `server/src/services/instanceLeaseService.js` (OBS-2)
- **Problem:** When an instance gracefully shuts down, calling `releaseInstanceLease` with an unconditional update `{ activeInstanceId: null }` could overwrite an `activeInstanceId` that had already been legitimately acquired by a newly booted instance.
- **Remediation:** Implemented atomic Compare-And-Swap (CAS) in `releaseInstanceLease`:
  ```javascript
  const updateResult = await BackupLease.findOneAndUpdate(
    { _id: 'singleton', activeInstanceId: instanceId },
    {
      $set: {
        activeInstanceId: null,
        instanceHeartbeat: null,
        updatedAt: now
      }
    },
    { new: true }
  );
  if (!updateResult) {
    logger.info(`[InstanceLease] Instance ${instanceId} release skipped: lease already owned by replacement instance`);
  }
  ```

### 3.4. `server/src/services/quiescenceService.js` (OBS-1, OBS-2)
- **Storage Drain Barrier Metadata (OBS-1):**
  Updated `markQuiesced` to record the application drain barrier in `BackupLease`:
  ```javascript
  lease.storageLocked = true;
  lease.storageLockType = 'APPLICATION_DRAIN_BARRIER';
  lease.storageLockedAt = now;
  ```
- **Single-Instance Reconcile & Guard (OBS-2):**
  In `acquire`, when `numActiveInstances === 0`, safe self-healing clears any stale `activeInstanceId`. When `numActiveInstances > 1`, acquisition immediately rejects with `MULTIPLE_INSTANCES_ACTIVE`.

### 3.5. `server/src/utils/recoveryVerifier.js` (OBS-3, OBS-4, OBS-5, OBS-6, OBS-8)
- **7-Pillar File Descriptor Architecture (OBS-8):**
  Implemented `readArtifactFd` using `fs.openSync(resolvedPath, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK)`. Verified `fstatSync.isFile()` to reject FIFOs and directory nodes before reading. Read content into an allocated memory buffer in a single non-blocking pass, computed SHA-256 over the buffer, and returned the verified buffer for JSON parsing.
- **Eliminated Re-reads (OBS-8):**
  Replaced subsequent `fs.readFileSync` calls with direct in-memory parsing of the verified buffers (`parsedManifest`, `parsedMongoBackup`, `parsedMinioInventory`).
- **Chronological Per-Key Journal Evaluation (OBS-4):**
  Grouped `storageJournals` records by object key. Sorted operations chronologically by `createdAt`/`updatedAt`. For conflicting operations with equal timestamps where ordering cannot be determined, fails closed with `CAUSAL_ORDERING_AMBIGUOUS` (`BLOCKED`).
- **Asymmetric 2PC State Matrix (OBS-5):**
  For `PutObject`, `COMMITTED` is terminal and requires presence in inventory. For `DeleteObject`, `CONFIRMED` and `COMMITTED` are both terminal and require absence from inventory. `COMPENSATED` and `ABANDONED` require absence from inventory.
- **Foreign Bucket Guard (OBS-6):**
  Added check in Stage 3: if `journal.bucket` does not match `manifest.storage.bucket`, immediately add `UNEXPECTED_STORAGE_BUCKET` failure.
- **CopyObject Null Payload Size (OBS-3):**
  If `journal.operation === 'CopyObject'` and `journal.payloadSize === null`, skips byte-size matching while still verifying presence in inventory.
- **TTLMonitor Advisory (OBS-1):**
  If TTLMonitor was not suppressed during quiescence and `options.strictTtl` is not set, records `TTL_MONITOR_UNSUPPRESSED_ADVISORY` in limitations rather than failing valid backups.

---

## 4. Verification and Regression Testing

All 57 verifier tests, 46 storage tests, and 35 quiescence tests were executed and passed:
1. `vitest run server/src/utils/recoveryVerifier.test.js` $\rightarrow$ 57/57 passed (178ms)
2. `vitest run server/src/services/StorageService.test.js` $\rightarrow$ 46/46 passed (141ms)
3. `vitest run server/src/controllers/quiescenceClosureK1402.test.js` $\rightarrow$ 25/25 passed (35.32s)
4. `vitest run server/src/controllers/quiescenceInstanceFencing.test.js` $\rightarrow$ 7/7 passed (2.11s)
5. `vitest run server/src/controllers/quiescenceSingleInstance.test.js` $\rightarrow$ 3/3 passed (3.92s)

Linter and formatter status:
- `eslint`: 0 errors, 0 warnings.
- `prettier --check`: All files conform to code style.

---

## 5. Security & Safety Invariants Verified

- **INV-1 (Fail-Closed Admissions):** No ambiguous recovery set is admitted into service.
- **INV-2 (Zero Re-Read TOCTOU):** Manifest and inventory are read once through non-blocking file descriptors.
- **INV-3 (Non-Blocking Filesystem):** Named pipes are rejected in <10ms without event-loop hangs.
- **INV-4 (CAS Lease Protection):** Instance lease release is strictly conditional on current instance ownership.
- **INV-5 (PROH-01 Compliance):** Zero database mutations, zero live S3 interactions, zero physical backup/restore executions.
