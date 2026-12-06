# 03 — Test and Verification Results (M3.1)

- `npx vitest run server/src/controllers/responseController.test.js -t "downloadResponseFile"`: **18/18 passed** (`120 skipped`, `5.01s`, exit `0`).
- `npx vitest run server/src/controllers/responseController.test.js -t "Email"`: **3 passed | 10 failed (30,000ms timeout) | 125 skipped** (`303.92s`, exit `1`).
- Client Vitest (`13/13` files, `134/134` tests), `vite build` (exit `0`), and `npm run lint` (`0` errors) verified in M3.
