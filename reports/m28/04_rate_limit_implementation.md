# M28 Rate-Limit Implementation

- **`server/src/middleware/rateLimitPolicy.js`:** Exports `ipKey` (`ipKeyGenerator(req.ip)`), `userOrIpKey`, `formSubmissionKey`, `authenticatedFormKey`, `createRateLimitHandler(message)` (standardizing `429` JSON `{ success: false, message, retryAfter, ...(requestId ? { requestId } : {}) }` and `Retry-After` header), and `createRateLimiter` (`standardHeaders: true`, `legacyHeaders: false`, `testMax` in `NODE_ENV === 'test'`, `envVar` override).
- **Routes Updated:** `authRoutes.js`, `formRoutes.js`, `responseRoutes.js`, and `aiRoutes.js` now use `createRateLimiter` while preserving all existing limits, windows, and middleware ordering.
- **`server/src/middleware/rateLimitPolicy.test.js`:** 6/6 unit tests passed.
- **Limitation:** Process-local `MemoryStore` (per-replica; no shared Redis/Mongo store).
