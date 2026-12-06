# M28 Risk & Limitation Register

1. **Process-Local Email Tracking:** In-memory `emailLifecycle` is not durable across process crashes (`SIGKILL`).
2. **Process-Local Rate Limiting:** `express-rate-limit` `MemoryStore` is per-replica, not cluster-wide.
3. **Unresolved Action SHAs:** `actions/checkout@v4` and `actions/setup-node@v4` remain on `@v4` tags because immutable SHAs could not be verified online.
4. **Full-Suite Load Flakes:** `quiescenceDisconnectDrain.test.js:723` (`sleep(250)`) and `quiescenceSafetyRemediation.test.js` (`MongoInstance` 10s timeout) flaked under 94-file parallel load.
