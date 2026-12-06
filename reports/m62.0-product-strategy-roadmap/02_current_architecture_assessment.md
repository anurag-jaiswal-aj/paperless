# M62.0 — Current Architecture Assessment

- **Backend:** Express + Mongoose (`server/src/server.js` 1,358L, `formController.js` 3,638L, `responseController.js` 2,915L, `webhookController.js`). `protect` / `optionalAuth` in `authMiddleware.js` verify JWTs and `refreshTokens` session revocation, without workspace context.
- **Data Model:** `Form` and `Webhook` store `ownerId` (`ObjectId` ref `User`); `Response` and `WebhookDelivery` reference `formId`.
- **Background Workers:** `AppWorker` (`app_workers`) + `ReconciliationScheduler` + `WebhookDispatcherScheduler` with atomic CAS leases and graceful shutdown.
- **Frontend:** React 18 + Redux Toolkit (`authSlice.js`, `formSlice.js`, `themeSlice.js`) + `FormBuilder.jsx` (2,293L) + `Responses.jsx` + `WebhookManager.jsx`.
