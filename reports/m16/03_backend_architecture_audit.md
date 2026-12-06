# 03 — Backend Architecture Audit

## Verified Facts
- Mandatory replica-set transactions (`withRequiredTransaction`) are used for `submitResponse`, `deleteResponse`, `bulkDeleteResponses`, and `executeFormDeletion` (`T_claim`).
- `lockFormForResponseDeletion` prevents concurrent form-deletion races via `lifecycleVersion` and deletion-lease checks.
- `uploadAdmissionGate` (`server/src/routes/responseRoutes.js`) bounds concurrent multipart ingestion and cleans up temp files on disconnect/error.
- `server/src/server.js:1150-1151` stops `reconciliationScheduler` during graceful shutdown.

## Recommendations
- Fix `StorageJournal.confirmOperation` `vacuumAt` TTL leak for reconciled deletes.
- Add bounded `reconciliationPasses` retry/backoff and status/pass observability metrics in `StorageReconciliationService`.
