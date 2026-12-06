# M22.1 Failure Root Cause

In `server/src/controllers/quiescenceDisconnectDrain.test.js` (Scenario 2, lines 128–203):
1. The route handler executes `await sleep(350)` followed by `await Form.create(...)` (a real MongoDB replica-set write) before setting `writeFinished = true`.
2. The test body waits `waitForInFlightMutation()`, destroys `clientReq`, starts `drainInFlight(2000)`, sleeps `100ms`, sleeps `300ms` (400ms total), and asserts `expect(writeFinished).toBe(true)` at line 190 **before** `await drainPromise` at line 192.
3. Under full-suite parallel CPU/I/O load, `350ms + Form.create(...)` exceeds 400ms, causing `writeFinished` to still be `false` at line 190.

**Disposition:** Purely a test-side wall-clock race; no production defect.
