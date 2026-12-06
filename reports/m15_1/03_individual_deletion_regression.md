# 03 — Individual Deletion Regression

## Verified
- `deleteResponse` in `server/src/controllers/responseController.js` shares `lockFormForResponseDeletion`, `buildStorageDeletionPlan`, and `dispatchPendingStorageDeletes`.
- Preserves `404` (missing form/response), `403` (non-owner), `409` (form deleting), `200` (`Response deleted successfully`), and Category A storage key classification.
- Benefits from the M15.1 `dispatchPendingStorageDeletes` fix (`journal: false` + `DISPATCHED` -> `CONFIRMED`/`AMBIGUOUS` transitions).
- Covered by `responseController.test.js` (151/151 passing) and `Responses.test.jsx` (`M13: deletes a single response`).
