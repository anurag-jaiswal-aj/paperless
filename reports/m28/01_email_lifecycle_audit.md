# M28 Email Lifecycle Audit

Inspected `responseController.js:1162-1180`, `authController.js:995-1001`, `EmailService.js`, `quiescenceGate.js`, `quiescenceService.js`, `server.js:766-778, 1103-1139`.

## Findings
- **Fire-and-forget path (`responseController.js:1162-1180`):** Post-commit `setImmediate(async () => { ... })` is unawaited and untracked; `SIGTERM`/`SIGINT` can close MongoDB (`server.js:821`) while `User.findById` or `sendEmail` is still in flight.
- **Request-awaited path (`authController.js:995-1001`):** `forgotPassword` awaits `emailService.sendEmail(...)` before `res.status(200)`, already bounded by `srv.close()`.
- **Quiescence constraint:** Best-effort notification emails must **not** use `trackMutationOperation` (which would falsely block `isDrained` and trigger `RECOVERY_REQUIRED`). Instead, a dedicated `emailLifecycle.js` tracker should be drained in `waitForLifecycleTasks` (`server.js:1103`) before MongoDB closes.
