# 04 — Remote Delete Idempotency

- Tested with deterministic fault injection in `storageReconciliationService.m17.test.js`:
  1. `DELETE_OBJECT` claimed -> `deleteFile` succeeds on mocked S3 -> `StorageJournal.confirmOperation` throws (`DB connection lost before confirm`).
  2. Subsequent recovery pass sees `headObject` 404 -> confirms `CONFIRMED` with 7-day `vacuumAt`.
  3. Repeated `reconcileRecord` on terminal `CONFIRMED` returns `SKIPPED_NOT_CLAIMED`.
- Note: Uses mocked `storageAdapter`, not live MinIO/S3.
