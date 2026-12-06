# M23.1 Quiescence Root Cause

In `server/src/services/quiescenceService.js`:
1. `heartbeat()` captures `const now = new Date(Date.now())` at line 657, then awaits `BackupLease.findById(...)` at line 664.
2. At lines 752–758, `getMonotonicRemainingMs(leaseId)` is called **after** the DB round-trip (and uses `os.uptime()` quantized to whole seconds).
3. Whenever the DB round-trip or uptime-second boundary produces `monotonicCeilingMs < ceilingTimeMs - 10`, `heartbeat()` intentionally clamps `hb.expiresAt` slightly below `acq.monotonicWatchdogDeadline.getTime()` (e.g. `1796112363320` vs `1796112363331`).
4. `quiescenceService.test.js:255` asserted exact equality `toBe(acq.monotonicWatchdogDeadline.getTime())`, which is brittle under full-suite load.
