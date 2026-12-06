# 00 — Root Cause and Fix (M3.1.1)

**Date:** 2026-11-28  
**File:** `server/src/controllers/responseController.test.js` (lines 5010–5080)

- **Root Cause:** `Batch C1/C2` enabled `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })` without `try/finally`, leaking fake timers into subsequent tests and `beforeEach` Mongoose `deleteMany({})` cleanup when `Batch C1/C2` failed or timed out.
- **Fix:** Wrapped `Batch C1/C2` in `try { ... } finally { vi.useRealTimers(); }` and added `Batch C1/C2 timer isolation: real timers are restored for subsequent tests` (`expect(vi.isFakeTimers()).toBe(false)`).
