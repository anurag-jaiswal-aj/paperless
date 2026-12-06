# M28 Rate-Limit Route Inventory

All limiters use **process-local `MemoryStore`** (per-replica; no shared Redis/Mongo store).

| Route Group | Auth | Current Limiter(s) | `429` Shape |
|---|---|---|---|
| `/api/auth/*` (`authRoutes.js`) | Public / `protect` (`/me`) | `authLimiter` (100/15m), `passwordLimiter` (10/1h) | **Inconsistent** (missing `retryAfter`, `requestId`, `standardHeaders`) |
| `/api/forms/*` (`formRoutes.js`) | `protect` / `optionalAuth` | `userFormReadLimiter`, `formCreationLimiter`, `publicFormFetchLimiter`, `formMutationLimiter`, `formDeletionLimiter` | Standardized (duplicated handlers) |
| `/api/responses/:formId` `POST` (`responseRoutes.js`) | Public | `submissionLimiter` (50/1h, `formId:ip`) | **Inconsistent** (missing `retryAfter`, `requestId`) |
| `/api/responses/*` (`responseRoutes.js`) | `protect` | `userResponseReadLimiter`, `userAnalyticsLimiter`, `analyticsLimiter`, `userExportLimiter`, `exportLimiter`, `userFileDownloadLimiter`, `responseDeletionLimiter` | Standardized (duplicated handlers) |
| `/api/ai/*` (`aiRoutes.js`) | `protect` | `aiLimiter` (20/15m, `userId \|\| ip`) | **Inconsistent** (missing `retryAfter`, `requestId`) |
| `/api/admin/quiescence/*` | `validateBackupToken` | `quiescenceRateLimiter` (30/1m, `skip: isLegitimateBackupRequest`) | Standardized |
| `/health`, `/api/health/ready` | Public | None (orchestrator probes) | N/A |
