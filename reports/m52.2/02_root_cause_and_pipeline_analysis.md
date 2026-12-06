# M52.2 — Root Cause & Pipeline Analysis

- **Pipeline Trace:**
  1. `GET /health` with `Origin: http://localhost:5000` enters `cors(...)` in `server/src/server.js:178-197`.
  2. `isTrustedOrigin('http://localhost:5000')` (`server/src/middleware/csrfProtection.js:8-33`) returned `false` because `FRONTEND_URL` (`http://localhost:5173`) was set in the test environment, making `origins.size > 0` and skipping the local dev/test fallback (`http://localhost:5000`).
  3. `cors` invoked `callback(new Error('Not allowed by CORS'))`, producing HTTP `500`.
- **Conclusion:** Test setup defect in `server.test.js` (missing `TRUSTED_ORIGINS` configuration for the secondary origin), not an application CORS/CSRF defect.
