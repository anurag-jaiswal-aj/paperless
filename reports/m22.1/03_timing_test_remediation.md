# M22.1 Timing Test Remediation

## `server/src/controllers/quiescenceDisconnectDrain.test.js` (Scenario 2)

- Replaced `await sleep(350)` inside `trackMutationOperation` with a deterministic deferred promise gate (`writeGate` / `releaseWrite`).
- After `clientReq.destroy()` and `await sleep(50)` while `writeGate` is held, the test asserts `writeFinished === false`, `drainResolved === false`, `getInFlightMutationCount() === 1`, and `getActiveOperationCount() === 1`.
- Removed the brittle `await sleep(300)` wall-clock race; instead, `releaseWrite()` is called and `await drainPromise` (bounded at `2000ms` via `drainInFlight(2000)`) is awaited before asserting `writeFinished === true`, `drainResolved === true`, `0` counts, and `Form.findById(savedDocId)` persistence.
- Zero production code was modified.
