# 00 — Failure Reproduction and Root Cause (M3.1.2)

- **Root Cause:** In `server/src/controllers/responseController.js:2422`, `downloadResponseFile` accessed `req.query.inline` without optional chaining (`req.query?.inline`). In `Batch C1/C2` and `Batch C2` (`responseController.test.js`), the mock `req` omitted `query`, throwing `TypeError: Cannot read properties of undefined (reading 'inline')` before `fileData.stream.pipe(res)` was called. `downloadResponseFile` caught the error and called `next(err)` silently, leaving `await new Promise((resolve) => resStream.once('pipe', resolve))` unresolved until the 30,000ms timeout.
- **Why M3.1.1 Was Insufficient:** M3.1.1 fixed fake-timer restoration (`afterEach(() => vi.useRealTimers())`), which prevented timer leaks, but did not fix the `TypeError` on `req.query.inline` inside `downloadResponseFile`.
- **Fix:** Changed `req.query.inline` to `req.query?.inline` in `server/src/controllers/responseController.js:2422`.
