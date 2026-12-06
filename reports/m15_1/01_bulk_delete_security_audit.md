# 01 — Bulk Delete Security Audit

## Verified
- **Route & Auth:** `protect`, `validateObjectId('formId')`, `responseDeletionLimiter`, `withMutationScope(bulkDeleteResponses)` in `server/src/routes/responseRoutes.js`.
- **CSRF:** `isPublicFormSubmission` in `server/src/middleware/csrfProtection.js` does not match `POST /api/responses/:formId/bulk-delete`, so CSRF origin checks apply.
- **Authorization & Isolation:** `lockFormForResponseDeletion` verifies `ownerId === req.user.id` (`403`), form existence (`404`), and `status` not in `['deleting', 'delete_failed']` (`409`). `Response.find` and `Response.deleteMany` both scope by `{ _id: { $in: ... }, formId }`.
- **Input Validation:** Rejects non-arrays, empty arrays, >50 IDs, and non-24-hex ObjectIds with `400`. Deduplicates IDs via `Set`.

## Corrected in M15.1
- Added plain-object body check (`!req.body || typeof req.body !== 'object' || Array.isArray(req.body)`) and unknown-key rejection (`Object.keys(req.body).filter(k => k !== 'responseIds')`) returning `400` in `bulkDeleteResponses`.
