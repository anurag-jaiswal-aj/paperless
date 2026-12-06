# M28 Email Tracking Implementation

- **`server/src/services/emailLifecycle.js`:** Tracks active email tasks in a `Set` of `{ promise, controller }` with `accepting` flag. `trackEmailTask(fn)` rejects new work once `drainEmailTasks` begins, wraps `fn(controller.signal)` in `Promise.resolve().then(...)` with `.finally()` cleanup (no counter leaks), and `drainEmailTasks(timeoutMs = 5000)` races `Promise.allSettled` against `timeoutMs`, aborting remaining tasks via `AbortController` and returning `{ drained, remaining }`.
- **`server/src/controllers/responseController.js`:** Wrapped `setImmediate` email dispatch with `trackEmailTask((signal) => ...)` passing `abortSignal: signal` to `emailService.sendEmail`.
- **`server/src/server.js` (`waitForLifecycleTasks`):** Calls `await drainEmailTasks(rem)` before MongoDB closes, without touching `quiescenceGate` counters or `RECOVERY_REQUIRED`.
- **`server/src/services/emailLifecycle.test.js`:** 8/8 unit tests passed.
