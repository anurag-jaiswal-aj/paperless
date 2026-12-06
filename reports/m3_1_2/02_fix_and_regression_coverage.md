# 02 — Fix and Regression Coverage (M3.1.2)

- `server/src/controllers/responseController.js:2422`: `const wantsInline = req.query?.inline === '1' || req.query?.inline === 'true';`
- `server/src/controllers/responseController.test.js:5010-5082`: `afterEach(() => vi.useRealTimers())`, `try/finally`, and `Batch C1/C2 timer isolation` (`expect(vi.isFakeTimers()).toBe(false)`).
