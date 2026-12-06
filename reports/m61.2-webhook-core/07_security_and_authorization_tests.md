# M61.2 — Security and Authorization Tests

- **`server/src/utils/webhookSecurity.test.js` (6/6 passed):** Covers SSRF URL blocking, IPv4/IPv6/IPv4-mapped IPv6 blocklists, mixed DNS rebinding defense, AES-256-GCM encryption/tamper detection/fail-closed key check, HMAC timing-safe verification, and retry classification.
- **`server/src/controllers/webhookController.test.js` (4/4 passed):** Covers `createWebhook` one-time secret disclosure, SSRF/event rejection, `403` ownership enforcement, and `regenerateWebhookSecret`.
