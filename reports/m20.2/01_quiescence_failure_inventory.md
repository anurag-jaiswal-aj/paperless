# 01 — Quiescence Failure Inventory

Executed `npx vitest run --project server server/src/controllers/quiescenceInitRace.test.js server/src/controllers/quiescenceEventLoopStall.test.js server/src/controllers/quiescenceHostSuspend.test.js server/src/controllers/quiescenceReliability.test.js server/src/controllers/quiescenceWatchdogRestart.test.js server/src/controllers/quiescenceWorkerRace.test.js`:
- **Exit Code:** `1`
- **Result:** **6 failed test files, 20 failed | 30 passed (50)**
  - `quiescenceEventLoopStall.test.js` (`TS-ELS-01`): expected `NORMAL` / `201`, received `RECOVERY_REQUIRED`.
  - `quiescenceHostSuspend.test.js` (`TS-SUSP-01`): expected `NORMAL`, received `RECOVERY_REQUIRED`.
  - `quiescenceInitRace.test.js` (`TS-RACE-01`, `TS-RACE-03`): expected `recovered: true` / `QUIESCED`, received `recovered: false` / `RECOVERY_REQUIRED`.
  - `quiescenceReliability.test.js` (3 failed): expected `NORMAL` / `QUIESCED` after expiry/restart, received `RECOVERY_REQUIRED`.
  - `quiescenceWatchdogRestart.test.js` (9 failed): expected `NORMAL` / clamped `getMonotonicRemainingMs()`, received `RECOVERY_REQUIRED` / `Infinity`.
  - `quiescenceWorkerRace.test.js` (3 failed): expected `QUIESCED` / `shouldPauseWorker() === false` / `transitionToQuiesced() === true`, received `RECOVERY_REQUIRED` / `true` / `false`.
