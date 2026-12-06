# M29 Disconnect-Drain Failure Analysis

- **File:** `server/src/controllers/quiescenceDisconnectDrain.test.js` (`Scenario 10`, lines 648–747).
- **Root Cause:** Wall-clock race between `await sleep(350)` + `Form.create(...)` in `/api/adversarial-backup-race` and `await sleep(100)` + `await sleep(250); expect(docInserted).toBe(true);` in the test body under 94-file full-suite CPU load.
