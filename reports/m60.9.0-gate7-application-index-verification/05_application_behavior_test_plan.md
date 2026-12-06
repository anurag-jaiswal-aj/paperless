# M60.9.0 — Application Behavior Test Plan

- Live read-only API checks: `/api/health`, `/api/health/ready`, `/api/forms` (unauthenticated), `/api/auth/me` (unauthenticated).
- Regression suite: `server.test.js`, `schemaCompatibilityGate.test.js`, `indexMigration.test.js`.
