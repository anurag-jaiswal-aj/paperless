# M61.2.1 — Secret and HMAC Security Verification

- **Encryption at Rest:** `aes-256-gcm` with HKDF-SHA256 from `WEBHOOK_ENCRYPTION_KEY` (>=32 chars, fail-closed); `secretEncrypted` has `select: false`.
- **HMAC Signing:** `X-Paperless-Signature-256: sha256=<hex>` signs exact UTF-8 body bytes; verified with `crypto.timingSafeEqual`.
