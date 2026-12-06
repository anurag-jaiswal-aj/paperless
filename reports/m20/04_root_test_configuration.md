# 04 — Root Test Configuration

Created `vitest.config.mjs` with:
- `server` project: `include: ['server/**/*.test.js']`, `environment: 'node'`, `globals: true`, `hookTimeout: 30000`, `testTimeout: 30000`, excluding `node_modules` and live-MinIO suites.
- `./client/vitest.config.js` project for frontend `jsdom` tests.
