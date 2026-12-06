# Storage Deletion Failure Analysis (`D01` 503 Investigation)

## 1. Reproduction Attempt
- **Command**: `npx vitest run --project server server/src/controllers/storageJournalIntegration.test.js`
- **Isolated single run**: `26 passed (26)`, `0` failures.
- **Repeated isolated runs (10 consecutive runs)**: All `10` runs passed `26/26` with `0` failures.

## 2. Exact `503` Originating Code Path
In `D01: Normal deletion removes response and deletes S3 object` (`server/src/controllers/storageJournalIntegration.test.js:1040-1057`), `DELETE /api/responses/:formId/:responseId` invokes `deleteResponse` (`server/src/controllers/responseController.js:2449`):
1. `deleteResponse` executes `withRequiredTransaction(...)` to delete the `Response` document and create the `StorageJournal` delete intent.
2. `deleteResponse` calls `dispatchPendingStorageDeletes(txResult.pendingDeleteOps, req.params.formId)` (`server/src/controllers/responseController.js:2497`), which invokes `storageService.deleteFile(...)`.
3. `StorageService` calls `assertStorageMutationAllowed()` (`server/src/services/StorageService.js:209-247`), which throws an error with `status = 503` / `statusCode = 503` under any of three conditions:
   - `isMutationAdmissionClosed()` (`server/src/middleware/quiescenceGate.js:33`): `mutationAdmissionState !== 'OPEN'` (e.g., `'CLOSED'`, `'SHUTDOWN'`, or `'RECOVERY_REQUIRED'`) -> `503 MUTATION_ADMISSION_CLOSED`.
   - `!isInstanceLeaseValid()` (`server/src/services/instanceLeaseService.js:72`) -> `503 INSTANCE_FENCED`.
   - `await isQuiescenceActive()` (`server/src/middleware/quiescenceGate.js`) -> `503 BACKUP_QUIESCENCE_ACTIVE`.
4. `deleteResponse` catches the error and forwards it via `next(error)` (`server/src/controllers/responseController.js:2504`) to `errorHandler`, which responds with HTTP `503`.

## 3. Root Cause in Test Harness
In `server/src/controllers/storageJournalIntegration.test.js`:
- `beforeEach` reset `InstanceLease`, `InstanceLeaseSlot`, `StorageJournal`, etc., and called `acquireInstanceLease({ skipHeartbeat: true })`, but did **not** reset `quiescenceGate` (`openMutationAdmission()`) or clear `BackupLease` (`BackupLease.deleteMany({})`).
- If `mutationAdmissionState` in `quiescenceGate.js` or a `BackupLease` document is left in a non-`OPEN` / `RECOVERY_REQUIRED` / `QUIESCED` state in the same worker or DB, `assertStorageMutationAllowed()` rejects the S3 delete in `D01` with `503`.
- No production defect was found in `StorageJournal`, `StorageService`, or `quiescenceGate`.
