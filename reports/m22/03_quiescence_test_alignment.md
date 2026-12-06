# M22 Quiescence Test Alignment

## 1. Agent A Scope (`quiescenceWatchdogRestart.test.js`, `quiescenceInitRace.test.js`, `quiescenceReliability.test.js`, `quiescenceWorkerRace.test.js`)

- `quiescenceInitRace.test.js`: Aligned `TS-RACE-01`, `TS-RACE-02`, and `TS-RACE-03` with `RECOVERY_REQUIRED` (`recovered: false`).
- `quiescenceReliability.test.js`: Aligned lease expiry and server restart tests (both unexpired and expired persisted leases) to expect `RECOVERY_REQUIRED`, `503` on mutations, and `200` on reads/health.
- `quiescenceWatchdogRestart.test.js`: Aligned restart lifecycle, clock-jump, and 2D.1B Scenarios 1–2 to expect `RECOVERY_REQUIRED`, cleared monotonic watchdog, and `503` on mutations.
- `quiescenceWorkerRace.test.js`: Aligned Test 5 and Test 7 to expect `RECOVERY_REQUIRED`, `shouldPauseWorker() === true`, and skipped worker tasks; fixed Test 9 (`TS-WA-01`) by passing `enforceDrain: false` after `await drainInFlight(1000)`.
- **Verification:** `4/4` files passed, `44/44` tests passed, exit code `0`.

## 2. Agent B Scope (`quiescenceService.test.js`, `quiescenceEventLoopStall.test.js`, `quiescenceHostSuspend.test.js`)

- `quiescenceService.test.js`: Aligned `getStatus()` expired lease test and `initialize()` expired/unexpired lease tests to expect `RECOVERY_REQUIRED` with preserved `leaseId`.
- `quiescenceEventLoopStall.test.js`: Aligned `TS-ELS-01` to expect `RECOVERY_REQUIRED` and `503` from `quiescenceGate`.
- `quiescenceHostSuspend.test.js`: Aligned `TS-SUSP-01` to expect `RECOVERY_REQUIRED` and `shouldPauseWorker() === true`.
- **Combined Stage A+B Verification (with `lifecycleRecovery.test.js`):** `8/8` files passed, `84/84` tests passed, exit code `0`.
