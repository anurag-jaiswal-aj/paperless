# M61.2 — Submission Event and Outbox Design

- **Integration Point:** `server/src/controllers/responseController.js` inside `withRequiredTransaction` right after `Response.create([docData], { session })`.
- **Atomicity & Non-Blocking:** `WebhookDelivery.insertMany(deliveryDocs, { session })` commits atomically with `Response` without blocking `POST /api/responses/:formId`.
- **Idempotency:** Fast-path and `E11000` idempotency retries never re-enter `Response.create`, and `WebhookDelivery` enforces a unique partial index on `{ webhookId: 1, responseId: 1, eventType: 1 }`.
