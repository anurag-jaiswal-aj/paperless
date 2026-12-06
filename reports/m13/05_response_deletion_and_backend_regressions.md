# 05. Response Deletion and Backend Regressions

- **Confirmed & Fixed (`Responses.jsx:949`):** `api.delete('/responses/${id}/${targetId}')` -> `api.delete('/api/responses/${id}/${targetId}')`.
- **Confirmed & Fixed (`formController.js:2623`):** `updateQuestion` now returns `{ statusCode: 400, message: validationErr }` instead of calling `res.status(400).json(...)` inside `withRequiredTransaction`.
- **`duplicateForm`:** Copies `settings` to the new draft while resetting `status: 'draft'` and `version: 0`.
