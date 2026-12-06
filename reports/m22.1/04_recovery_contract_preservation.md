# M22.1 Recovery Contract Preservation

- `quiescenceGate.js` (`tryRelease`, `trackMutationOperation`, `drainInFlight`) and `quiescenceService.js` (`drainInFlight`, `RECOVERY_REQUIRED` fail-closed behavior) were not modified.
- Scenario 2 continues to prove that a client disconnect during an in-flight DB write does not prematurely resolve `drainInFlight(2000)`, that counts remain `1` until the write settles, and that the write persists to MongoDB.
