# M21 Known Failure Assessment

## 1. Remaining 9 Failed Backend Files (M20.5.2 Baseline)

1. **7 Quiescence Contract-Drift Suites** (`quiescenceWatchdogRestart.test.js`, `quiescenceInitRace.test.js`, `quiescenceReliability.test.js`, `quiescenceWorkerRace.test.js`, `quiescenceService.test.js`, `quiescenceEventLoopStall.test.js`, `quiescenceHostSuspend.test.js`):
   - **Root Cause:** Test assertions expect pre-hardening `NORMAL`/`QUIESCED` auto-recovery, whereas production `quiescenceService.js` enforces the verified fail-closed `RECOVERY_REQUIRED` contract.
   - **Disposition:** Test-suite contract alignment needed; do not weaken `RECOVERY_REQUIRED`.
2. **`lifecycleRecovery.test.js`** (4/6 passed, 2 failed: `TS-LR-04`, `TS-LR-05`):
   - **Root Cause:** Same `RECOVERY_REQUIRED` contract drift in `TS-LR-04` and `TS-LR-05`.
   - **Disposition:** Align `TS-LR-04` and `TS-LR-05` with `RECOVERY_REQUIRED`.
3. **`storageLifecycleMinioE2E.test.js`**:
   - **Status in M21:** Verified **13/13 passed** (6.57s) when MinIO/Docker is available.
   - **Disposition:** Infrastructure-dependent E2E suite; should be explicitly documented/excluded alongside `minioIntegration.test.js` and `S3StorageProviderMinioConformance.test.js` in `vitest.config.mjs` default runs if MinIO is not guaranteed in CI.
