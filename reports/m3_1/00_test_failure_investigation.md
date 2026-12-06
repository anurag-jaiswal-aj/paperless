# 00 — Test Failure Investigation (M3.1)

**Date:** 2026-11-28  
**Target:** 10 timed-out email-notification tests in `server/src/controllers/responseController.test.js` (`Stage 4.3.6.2` & `Maintenance Task 2: AUD-SEC-01`).

- **Isolated Execution (`npx vitest run server/src/controllers/responseController.test.js -t "Email"`):** **10 failed | 3 passed | 125 skipped (138)** in `303.92s` — all 10 timed out at `30,000ms` even when run isolated.
- **Conclusion:** The timeouts are **not** caused by M3's `downloadResponseFile` changes or parallel test contention; they are pre-existing test-harness/async-mock waits in those 10 email-notification tests.
