# M60.6.9 — Regression Coverage

Added `describe('4b. Server Dockerfile Packaging Verification (server/Dockerfile)', ...)` to `server/src/config/dockerNetworkConnectivity.test.js` (lines 276–286), asserting that the final runtime stage of `server/Dockerfile`:
- Copies `/app/src` to `./src` with `--chown=node:node`
- Copies `/app/migrations` to `./migrations` with `--chown=node:node`
- Declares `USER node`
