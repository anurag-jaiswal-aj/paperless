# M61.2 — Webhook Data Model and API Contract

- **`server/src/models/webhook.js`:** `Webhook` (`formId`, `ownerId`, `url`, `enabled`, `events: ['response.submitted']`, `secretEncrypted` with `select: false`, `secretPrefix`).
- **`server/src/models/webhookDelivery.js`:** `WebhookDelivery` (`webhookId`, `formId`, `responseId`, `eventId`, `eventType`, `payload`, `status`, `attemptCount`, `maxAttempts`, `nextAttemptAt`, `lastHttpStatus`, `failureReason`, `leaseOwner`, `leaseExpiresAt`), with unique partial index `{ webhookId: 1, responseId: 1, eventType: 1 }`.
- **Owner-Only APIs (`/api/forms/:formId/webhooks`):** `POST /`, `GET /`, `GET /:webhookId`, `PUT /:webhookId`, `DELETE /:webhookId`, `POST /:webhookId/regenerate-secret`, `POST /:webhookId/test`, `GET /:webhookId/deliveries`.
