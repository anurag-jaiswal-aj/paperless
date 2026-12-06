# Route and Authorization Results

## 1. Route Registration Stack

The duplicate form endpoint is registered in `server/src/routes/formRoutes.js`:
```js
router.post(
  '/:id/duplicate',
  protect,
  validateObjectId('id'),
  formCreationLimiter,
  withMutationScope(duplicateForm)
);
```

### Middleware Analysis:
1. **`protect`**: Enforces valid JWT authentication and populates `req.user`. Anonymous or unauthenticated requests are rejected with `401 Unauthorized`.
2. **`validateObjectId('id')`**: Validates that `:id` is a valid 24-character hex ObjectId before reaching the controller. Malformed IDs return `400 Bad Request`.
3. **`formCreationLimiter`**: Governs duplicate operations under the creation rate-limiting tier, guarding against resource exhaustion or spam.
4. **`withMutationScope(duplicateForm)`**: Integrates with the quiescence gate for zero-downtime draining and graceful server shutdown.

## 2. Authorization & Pre-Flight Checks

The handler `duplicateForm` in `server/src/controllers/formController.js` enforces three pre-flight conditions:
1. **Form Existence (`404 Not Found`)**:
   ```js
   const sourceForm = await Form.findById(req.params.id);
   if (!sourceForm) {
     return res.status(404).json({ success: false, message: 'Form not found' });
   }
   ```
2. **Owner-Only Authorization (`403 Forbidden`)**:
   ```js
   if (sourceForm.ownerId.toString() !== req.user.id) {
     return res.status(403).json({ success: false, message: 'Not authorized to duplicate this form' });
   }
   ```
   Ensures strict multi-tenant boundary separation; users cannot duplicate other users' private forms.
3. **Deletion State Guard (`409 Conflict`)**:
   ```js
   if (sourceForm.status === 'deleting' || sourceForm.status === 'delete_failed') {
     return res.status(409).json({
       success: false,
       message: 'Cannot duplicate a form that is being deleted or failed deletion'
     });
   }
   ```
   Prevents cloning forms undergoing cascading S3/database deletion or marked in an inconsistent deletion state.

## 3. Test Evidence

Tested in `server/src/controllers/formController.test.js`:
- Non-owner request receives HTTP `403`.
- Random ObjectId receives HTTP `404`.
- Form in `'deleting'` status receives HTTP `409`.
- Form in `'delete_failed'` status receives HTTP `409`.
- Legitimate owner request receives HTTP `201`.
