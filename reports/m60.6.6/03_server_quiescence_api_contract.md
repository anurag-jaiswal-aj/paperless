# M60.6.6 — Server Quiescence API Contract (Agent B)

- In workspace source `server/src/server.js:364`: `app.use('/api/admin/quiescence', quiescenceRoutes);`.
- `server/src/routes/quiescenceRoutes.js`: `POST /api/admin/quiescence/acquire`, `drain`, `release`, `heartbeat`, `status`, protected by `quiescenceRateLimiter` and `validateBackupToken` (`Authorization: Bearer <BACKUP_INTERNAL_TOKEN>`).
