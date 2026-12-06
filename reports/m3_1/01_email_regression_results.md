# 01 — Email Regression Results (M3.1)

Agent B verified `server/src/controllers/responseController.js:1061-1077`:
- Submission email notifications are scheduled post-commit via `setImmediate(async () => { ... })`.
- The entire async body is wrapped in `try { ... } catch (emailErr)` and logs `logger.warn('notification.email_failed', ...)`.
- `res.status(201).json(...)` is sent immediately; no real SMTP server is contacted in tests.
