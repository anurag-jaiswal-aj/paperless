# 00 — M15 & M15.1 Closure Verification

## Verified Facts
- `POST /api/responses/:formId/bulk-delete` is wired with `protect`, `validateObjectId('formId')`, `responseDeletionLimiter`, `withMutationScope(bulkDeleteResponses)` (`server/src/routes/responseRoutes.js:542-548`), and CSRF protection (`server/src/middleware/csrfProtection.js:57-62`).
- `bulkDeleteResponses` validates plain-object body, rejects unknown keys, enforces 1–50 valid 24-hex ObjectIds, deduplicates IDs, locks the form, scopes `Response.find` and `Response.deleteMany` to `formId`, and creates `StorageJournal` `PENDING` intents inside `withRequiredTransaction` (`server/src/controllers/responseController.js:2454-2548`).
- `dispatchPendingStorageDeletes` transitions `PENDING` → `DISPATCHED`, calls `storageService.deleteFile(op.key, { operationId: op.operationId, formId, journal: false })`, and updates `StorageJournal` to `CONFIRMED` (with `vacuumAt: now + 7 days`) or `AMBIGUOUS` (with `quarantinedUntil: now + 40000`) (`server/src/controllers/responseController.js:2343-2386`).
- `StorageReconciliationService.reconcileBatch` polls `[AMBIGUOUS, CREATED, PENDING, DISPATCHED, RECONCILING]` (`server/src/services/storageReconciliationService.js:569-585`), making `PENDING`, `DISPATCHED`, and `AMBIGUOUS` recoverable after process interruption.
- `Responses.jsx` renders KPI cards, `Submissions Over Time` chart, Card/Table view toggle, current-page multi-select, bulk delete `ConfirmDialog`, and analytics refresh (`analyticsSeqRef`).
- `Dashboard.jsx` renders pagination controls, `requestSeqRef` stale-request protection, and server-side `search`/`status` refetching when paginated.

## Known Limitations
- Storage cleanup tests in `responseController.test.js` used mocked `storageService.deleteFile` rather than live MinIO/S3.
