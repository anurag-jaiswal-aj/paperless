# M60.6.14 — Quiescence Admin Interface Root Cause (Agent A)

- **Source**: `server/src/controllers/quiescenceController.js` → `validateBackupToken(req, res, next)` (lines 109–122), mounted on `server/src/routes/quiescenceRoutes.js` (line 19).
- **Controlling variable**: `BACKUP_INTERNAL_TOKEN` (default: `undefined`).
- **Condition**: When `!configuredToken || typeof configuredToken !== 'string' || configuredToken.trim() === ''`, returns `HTTP 503` (`Backup administrative interface disabled`).
- **Authentication**: `Authorization: Bearer <BACKUP_INTERNAL_TOKEN>` (<= 128 chars, SHA-256 `crypto.timingSafeEqual`).
- **Scope**: Setting `BACKUP_INTERNAL_TOKEN` only in `.env.staging` leaves production disabled (`503`) and exposes no new routes. Container recreation is required to inject the env var.
