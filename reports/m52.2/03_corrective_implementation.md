# M52.2 — Corrective Implementation

- Updated `Stage 4.3.5 Batch A: CORS and CSRF Trusted Origin Alignment` in [server.test.js](file:///Users/anurag/Developer/paperless/server/src/server.test.js) to set `process.env.TRUSTED_ORIGINS = 'http://localhost:5173,http://localhost:5000'` in `beforeEach` and restore it in `afterEach`.
- Zero production CORS/CSRF security controls were weakened; untrusted origins (`https://malicious-site.com`) remain rejected.
