# 02 — Product Feature Inventory

| Feature | Status | Frontend Evidence | Backend Evidence | Limitations / Impact |
|---|---|---|---|---|
| Auth & Session Management | **IMPLEMENTED AND VERIFIED** | `Login.jsx`, `ResetPassword.jsx`, `api.js` | `authController.js`, `authMiddleware.js` | `Register.jsx` lacks unit tests |
| Form Builder & OCC Autosave | **IMPLEMENTED AND VERIFIED** | `FormBuilder.jsx` | `formController.js` | Monolithic (1,471 LOC); native `alert`/`confirm` |
| Public Form Submission & Upload | **PARTIALLY IMPLEMENTED** | `PublicForm.jsx` | `formController.js`, `responseController.js` | `getForm` strips `validation` rules (`formController.js:195-203`) |
| Response Analytics & Export | **IMPLEMENTED AND VERIFIED** | `Responses.jsx` | `responseController.js` | `getForms` count includes `pending` `commitStatus` |
| Response Deletion | **PARTIALLY IMPLEMENTED** | Missing in `Responses.jsx` | `DELETE /api/responses/:formId/:responseId` | Built on backend (`responseController.js:2161`), unwired in UI |
| AI Insights & Writing | **IMPLEMENTED BUT INCOMPLETELY VERIFIED** | `FormBuilder.jsx`, `Responses.jsx` | `aiController.js`, `AIService.js` | `buildSafeResponseDataset` includes `pending` `commitStatus` |
| Inline File Preview | **MISSING** | `Responses.jsx:73-90` (download link only) | `downloadResponseFile` | Users must download files to view them |
| 404 Catch-All Route | **MISSING** | `App.jsx:70-105` | N/A | Unknown routes render blank |
