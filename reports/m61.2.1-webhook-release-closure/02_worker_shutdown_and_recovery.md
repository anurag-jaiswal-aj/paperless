# M61.2.1 — Worker Shutdown and Recovery

- **`server/src/server.js` (Step 5a):** Wired `getWebhookDispatcherScheduler().stop({ timeoutMs: Math.min(timeoutMs, 5000) })` alongside `reconciliationScheduler.stop()`, logging and pushing any error to `errors` without blocking server close.
- **`WebhookDispatcherScheduler.stop()`:** Sets `state = 'DRAINING'`, clears `pollTimer` and `heartbeatTimer`, calls `AppWorker.markDraining`, races `activeBatchPromise` up to `timeoutMs`, calls `AppWorker.releaseRole`, and transitions to `STOPPED`. Repeated `stop()` calls are idempotent; jobs exceeding `timeoutMs` remain in `PROCESSING` until `leaseExpiresAt < now` for automatic recovery.
