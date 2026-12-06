# M60.6.15 — Quiescence Endpoint Security Audit

- `validateBackupToken` (`server/src/controllers/quiescenceController.js:109-122`) checks `BACKUP_INTERNAL_TOKEN` first (returning `503` if unset), then validates `Authorization: Bearer <token>` via SHA-256 `crypto.timingSafeEqual` (returning `401` if invalid) before any handler runs.
- Sending a dummy invalid token to `POST /api/admin/quiescence/acquire` safely verifies enablement (`401` vs `503`) without acquiring a lease.
