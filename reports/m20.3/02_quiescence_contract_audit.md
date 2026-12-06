# 02 — Quiescence Contract Audit

- `quiescenceService.js` implements **Remediation F2/F3 & Invariants INV-4/INV-5**:
  - `initialize()` transitions any interrupted non-`NORMAL` state (`DRAINING`, `QUIESCED`, `ACQUIRING`, `RELEASING`) to `RECOVERY_REQUIRED` (`recovered: false`) and calls `clearMonotonicWatchdog()`.
  - `getStatus()` transitions expired active leases to `RECOVERY_REQUIRED` (never `NORMAL`), keeping `shouldPauseWorker()` returning `true`.
- **Authoritative Verification:** `quiescenceSafetyRemediation.test.js` and `quiescenceGate.test.js` test and pass against this hardened fail-closed contract.
