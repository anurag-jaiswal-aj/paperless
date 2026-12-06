# M8 — Backend Architecture Audit (Agent A)

1. **Missing Form Duplication Endpoint (`formRoutes.js`, `formController.js`):** No `POST /api/forms/:id/duplicate` to clone a form, its questions, and remap `visibilityRule.targetQuestionId`.
2. **Missing Response Search (`responseController.js`):** `getResponses` supports `page`, `limit`, `startDate`, `endDate`, but not keyword search.
3. **Missing Webhook / Notification Settings (`form.js`):** No per-form webhook or notification configuration.
4. **Unvalidated `allowedCategories` (`aiController.js`):** Non-array or non-string elements in `req.body.allowedCategories` can throw `TypeError` (500) instead of 400.
