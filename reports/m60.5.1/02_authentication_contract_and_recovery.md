# M60.5.1 — Authentication Contract & Recovery

- **Auth Contract (`authMiddleware.js:11-16`, `authController.js:212-281`)**: `sendTokenResponse` does **not** return a bearer token in JSON; it sets `HttpOnly`, `Secure: true` cookies (`NODE_ENV=production`).
- **Option A (Existing bearer token)**: Unavailable (no token returned in JSON or retained from M60.5).
- **Option B (Login flow)**: Unavailable (M60.5 in-memory random password was never printed/persisted; password reset is prohibited).
- **Option C (HTTPS cookie auth)**: Unavailable (`docker-compose.yml` exposes `127.0.0.1:5000` over HTTP only).
- **Outcome**: Stopped per Section 4 & Section 6 (**BLOCKED**); existing synthetic user preserved.
