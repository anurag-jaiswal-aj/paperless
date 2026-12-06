# M21 Final Roadmap Recommendation

## Recommended Next Milestone (M22)

**M22 — Quiescence & Lifecycle Test Alignment + Full-Backend CI Gate**

### Scope
1. Align the 7 legacy quiescence suites (`quiescenceWatchdogRestart.test.js`, `quiescenceInitRace.test.js`, `quiescenceReliability.test.js`, `quiescenceWorkerRace.test.js`, `quiescenceService.test.js`, `quiescenceEventLoopStall.test.js`, `quiescenceHostSuspend.test.js`) and `lifecycleRecovery.test.js` (`TS-LR-04`, `TS-LR-05`) to the verified fail-closed `RECOVERY_REQUIRED` contract without weakening production invariants.
2. Add `storageLifecycleMinioE2E.test.js` to `vitest.config.mjs` `exclude` (alongside `minioIntegration.test.js` and `S3StorageProviderMinioConformance.test.js`) and document it in `docs/TESTING.md`.
3. Promote `.github/workflows/ci.yml` from the 9-suite explicit server command to `npm run test:server` so all default-safe backend suites run on every PR and push.

### Deferred to M23+
- `PublicForm.jsx` grouped control accessibility & error focus (`C3`)
- `Responses.jsx` AI insights & `appliedSearch` alignment + Table View 4-column cap (`C2`)
- CI supply-chain hardening (`C5`) and `submitResponse` `setImmediate` email tracking (`C4`)
