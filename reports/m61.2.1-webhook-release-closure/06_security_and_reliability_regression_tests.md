# M61.2.1 — Security and Reliability Regression Tests

- `server/src/utils/webhookSecurity.test.js`: **6/6 passed**
- `server/src/controllers/webhookController.test.js`: **4/4 passed**
- `server/src/services/webhookWorker.test.js`: **4/4 passed** (IP pinning + SNI, `3xx` redirect rejection, timeout & 64KB cap, idle/stalled/repeated `stop()` + restart, disabled webhook cancellation, `RETRYING` transition)
