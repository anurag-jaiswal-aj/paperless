# M61.2 — Dispatcher and HMAC Implementation

- **`server/src/utils/webhookCrypto.js`:**
  - `encryptWebhookSecret` / `decryptWebhookSecret`: `aes-256-gcm` with HKDF key derivation from `WEBHOOK_ENCRYPTION_KEY` (fail-closed if <32 chars).
  - `signWebhookPayload` / `verifyWebhookSignature`: `X-Paperless-Signature-256: sha256=<hmac>` over exact UTF-8 body bytes, verified with `crypto.timingSafeEqual`.
- **`server/src/services/webhookDispatcher.js`:** Enforces 8s timeout, 64KB max response body, `rejectUnauthorized: true`, and `X-Paperless-Event-Id`, `X-Paperless-Event-Type`, `X-Paperless-Timestamp`, `X-Paperless-Signature-256` headers.
