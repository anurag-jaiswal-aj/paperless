# 01 — Execution and Hook Order Analysis (M3.1.2)

- Top-level `beforeEach` cleans 5 Mongoose collections and creates `User`, `Form`, `Question`.
- `Batch C` `afterEach(() => { vi.useRealTimers(); })` runs after every test in `Batch C` (even on timeout/failure), ensuring real timers are restored before subsequent Mongoose cleanup.
- `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })` is called after `Question.create` / `Response.create` so Mongoose driver timers are unaffected.
