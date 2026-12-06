# M61.2 — Operational and Receiver Documentation

## Receiver Verification Contract
1. Read raw request body bytes (do not re-serialize JSON before verifying).
2. Read `X-Paperless-Signature-256` (`sha256=<hex>`), `X-Paperless-Timestamp` (Unix seconds), and `X-Paperless-Event-Id`.
3. Compute `HMAC-SHA256(secret, rawBodyBytes)` and compare with `crypto.timingSafeEqual`.
4. Reject stale timestamps (e.g. >5 minutes) and deduplicate on `X-Paperless-Event-Id` (delivery is at-least-once).

## Environment Configuration
- `WEBHOOK_ENCRYPTION_KEY`: Required >=32-character secret for `aes-256-gcm` encryption of stored signing secrets.
