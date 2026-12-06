# M52.2 — CORS Failure Reproduction

- **Failing Test:** `server.test.js > Stage 4.3.5 Batch A: CORS and CSRF Trusted Origin Alignment > allows request and reflects Access-Control-Allow-Origin for secondary trusted origin`
- **Command:** `cd server && npx vitest run src/server.test.js`
- **Original Result:** `exit 1` — `53 passed, 1 failed` (`expected 500 to be 200`).
