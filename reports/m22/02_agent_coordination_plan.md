# M22 Agent Coordination Plan

## Exclusive File Ownership

- **Agent A (Implementation)**:
  - `server/src/controllers/quiescenceWatchdogRestart.test.js`
  - `server/src/controllers/quiescenceInitRace.test.js`
  - `server/src/controllers/quiescenceReliability.test.js`
  - `server/src/controllers/quiescenceWorkerRace.test.js`
- **Agent B (Implementation)**:
  - `server/src/services/quiescenceService.test.js`
  - `server/src/controllers/quiescenceEventLoopStall.test.js`
  - `server/src/controllers/quiescenceHostSuspend.test.js`
  - `server/src/controllers/lifecycleRecovery.test.js`
- **Agent C (Implementation)**:
  - `vitest.config.mjs`
  - `package.json`
  - `.github/workflows/ci.yml`
  - `docs/TESTING.md`
- **Agent D (Read-Only Reviewer)**:
  - Reviews all diffs after Agents A, B, and C complete.
- **Lead Agent**:
  - Owns contract approval, integration, staged verification (Stages A–F), preservation checks, and final M22 reports.
