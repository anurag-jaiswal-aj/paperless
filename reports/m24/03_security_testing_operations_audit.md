# M24 Security, Testing & Operations Audit

Inspected `package.json`, `vitest.config.mjs`, `.github/workflows/ci.yml`, `docs/TESTING.md`, `docker-compose.yml`, `.env.example`, `server.js`, `authMiddleware.js`, `csrfProtection.js`, `ingressGate.js`, `errorHandler.js`, `validateObjectId.js`, `authRoutes.js`, `formRoutes.js`, `responseRoutes.js`, `aiRoutes.js`, `quiescenceRoutes.js`, `responseController.js` (`downloadResponseFile`).

## Findings
- **[Medium]** `.env.example:49,56-57` & `docker-compose.yml:52-53,84-85`: Default/placeholder `PAPERLESS_INGRESS_SECRET` and `minio_admin`/`minio_password` fallbacks.
- **[Low]** `vitest.config.mjs:10-16` & `.github/workflows/ci.yml`: Live-MinIO suites are intentionally excluded from PR CI (`npm run test:minio` documented in `docs/TESTING.md`).
- **[Low]** `.github/workflows/ci.yml`: `npm run format:check` and `npm audit` are not run in CI.

Auth, CSRF, rate limiting, file download security (`INLINE_PREVIEW_MIME_TYPES`, `nosniff`), startup fail-fast checks, `/health/ready`, and 7-step graceful shutdown are all verified strong.
