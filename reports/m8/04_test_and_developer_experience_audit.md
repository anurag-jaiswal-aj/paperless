# M8 — Test and Developer Experience Audit (Agent C)

- Root `package.json` and `vitest.config.js` provide unified `npm test` (`vitest run`).
- Minor DX friction: `client/package.json` and `server/package.json` lack `"test"` scripts, and `client/src/utils/api.test.js` runs in `node` under root `vitest.config.js`.
- **Conclusion:** Not a blocking problem; product features should be prioritized over test reorganization.
