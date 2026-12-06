# F-04 Concurrency Regression

- Preserved: `Promise.all` concurrent lease acquisition, expired-lease takeover (`fenceEpoch` incremented), stale-owner fencing, and `TTLMonitor`-deletion simulation tests all pass.
