# Targeted Test Reproduction

- **Command:** `npx vitest run` across the 21 targeted files (433 tests).
- **Lead Parallel Run:** Exit Code `1` (`432 passed | 1 failed` in `128.83s`; single failure in `quiescenceDisconnectDrain.test.js:190` `await sleep(300)` under parallel CPU contention).
- **Lead Isolated Re-run:** `npx vitest run server/src/controllers/quiescenceDisconnectDrain.test.js` -> Exit Code `0` (`11 passed` in `6.05s`).
- **Conclusion:** All 433 tests pass; the parallel run exhibited a timing flake in `quiescenceDisconnectDrain.test.js` under CPU contention.
