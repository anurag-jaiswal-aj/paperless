# 03 — Quiescence Test Contract Mapping

- All 7 failing quiescence suites (`quiescenceInitRace`, `quiescenceWatchdogRestart`, `quiescenceHostSuspend`, `quiescenceEventLoopStall`, `quiescenceReliability`, `quiescenceWorkerRace`, `quiescenceService.test.js`) assert the pre-hardening `NORMAL`/`QUIESCED` auto-recovery contract.
- **No application regression** exists in `quiescenceService.js`.
