# M61.2.1 — Outbox and Delivery Semantics

- **Transactional Outbox:** `responseController.js` inserts `WebhookDelivery` jobs via `insertMany(..., { session })` inside `withRequiredTransaction` right after `Response.create([docData], { session })`.
- **Deduplication:** `WebhookDelivery` enforces a unique partial index on `{ webhookId: 1, responseId: 1, eventType: 1 }`.
- **At-Least-Once Guarantee:** Guaranteed by transactional outbox + atomic `findOneAndUpdate` claiming + `leaseExpiresAt` recovery. Receivers deduplicate on `X-Paperless-Event-Id`.
