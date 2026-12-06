# 02 — Quiescence Root Cause Analysis

- **Root Cause:** Spec/contract drift between older Workstream 2D.1/2D.1A/2D.1B/2D.1C tests and the hardened fail-closed `RECOVERY_REQUIRED` semantics in `server/src/services/quiescenceService.js` (Remediation F3 & Invariant INV-5).
- `quiescenceService.initialize()` transitions any interrupted quiescence state (`DRAINING`, `QUIESCED`, `ACQUIRING`, `RELEASING`) to `RECOVERY_REQUIRED` (`recovered: false`) and calls `clearMonotonicWatchdog()` (`getMonotonicRemainingMs()` → `Infinity`).
- `getStatus()` on an expired lease evaluates `effectiveStatus = BACKUP_LEASE_STATUS.RECOVERY_REQUIRED` (never `NORMAL`), keeping `shouldPauseWorker()` returning `true`.
