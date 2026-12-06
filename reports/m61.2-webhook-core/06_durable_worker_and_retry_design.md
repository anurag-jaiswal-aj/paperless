# M61.2 — Durable Worker and Retry Design

- **`server/src/models/appWorker.js`:** Added `APP_WORKER_ROLE.WEBHOOK_DISPATCH = 'webhook_dispatch'`.
- **`server/src/services/webhookWorker.js`:** `WebhookDispatcherScheduler` reuses `AppWorker` lease acquisition, heartbeat, quiescence coordination (`registerWorkerTask`, `isQuiescenceActive`, `shouldPauseWorker`), and graceful shutdown (`server/src/server.js`).
- **Retry Policy:** Exponential backoff with jitter (5s base, 1h max, `Retry-After` respected within bounds), permanent failure on `SsrfValidationError` and non-408/429 `4xx`.
