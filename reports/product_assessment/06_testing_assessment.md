# 06 — Testing Assessment

- **ESLint (`npm run lint`):** Passed (`0` errors/warnings across `client/src` and `server/src`).
- **Vitest (`npx vitest run --reporter=dot`):** `85/100` files passed (`2,118/2,165` tests, `270.48s`).
  - **Client:** `11/11` files passed (`128` tests). Missing tests for `Dashboard.jsx`, `Register.jsx`, `PrivateRoute.jsx`, and Redux slices.
  - **Server:** `74/89` files passed; `15` files (`47` tests) failed in unconfigured local env (`durableS3OrphanRecovery`, `quiescence*`, `securityAuditIntegration` 503, `storageLifecycleMinioE2E`, etc.).
- **DX Gap:** `npm test` mixes unit, `MongoMemoryReplSet`, and MinIO/Docker E2E tests into one 4.5-min run with no `test:unit` / `test:integration` split.
