# M21 Backend Architecture & Reliability Audit

## 1. Component Assessment

- **`server/src/controllers/responseController.js`**
  - **`submitResponse` (`setImmediate` email dispatch, lines 1162–1180):**
    - Email notification is dispatched post-commit via an untracked `setImmediate(async () => { ... })` callback.
    - While DB/storage mutations in `submitResponse` are wrapped with `trackMutationOperation` (lines 679, 734, 1068, 1213), the `setImmediate` email task is **not** registered with `trackMutationOperation` or any shutdown/drain tracker. During graceful shutdown or quiescence drain, in-flight email sends can be abruptly terminated without draining, though failures are caught and logged (`notification.email_failed`).
  - **`bulkDeleteResponses` (lines 2454–2568):**
    - Solidly structured: validates `responseIds` (strict key check, non-empty array, `MAX_BULK_DELETE_RESPONSES` cap, ObjectId hex validation, deduplication), executes inside `withRequiredTransaction` with `lockFormForResponseDeletion`, deletes matched responses, builds `StorageJournal` entries via `buildStorageDeletionPlan`, and dispatches `dispatchPendingStorageDeletes` post-commit.

- **`server/src/services/quiescenceService.js` vs Legacy Suites & `lifecycleRecovery.test.js`**
  - **`RECOVERY_REQUIRED` fail-closed contract:** `quiescenceService.js` consistently enforces a fail-closed contract: interrupted/expired leases, host reboots, watchdog expirations, and wall-clock rollbacks transition to `RECOVERY_REQUIRED` and keep mutation admission closed until explicit verified recovery (`recoverFromRequired`).
  - **`lifecycleRecovery.test.js`:** Running `npx vitest run server/src/controllers/lifecycleRecovery.test.js` yields **4/6 passed, 2 failed** (`TS-LR-04` and `TS-LR-05`). Both failures assert the pre-hardening auto-recovery contract (`QUIESCED` / `NORMAL`) where `quiescenceService.js` now returns `RECOVERY_REQUIRED`.
  - **7 legacy quiescence suites:** Per `reports/m20.3/03_quiescence_test_contract_mapping.md`, all 7 legacy suites (`quiescenceInitRace`, `quiescenceWatchdogRestart`, `quiescenceHostSuspend`, `quiescenceEventLoopStall`, `quiescenceReliability`, `quiescenceWorkerRace`, `quiescenceService.test.js`) likewise assert the pre-hardening `NORMAL`/`QUIESCED` auto-recovery contract rather than `RECOVERY_REQUIRED`.

- **`server/src/controllers/storageLifecycleMinioE2E.test.js`**
  - Running `npx vitest run server/src/controllers/storageLifecycleMinioE2E.test.js` yields **13/13 passed** (6.57s). Storage lifecycle and MinIO E2E behavior is green.
