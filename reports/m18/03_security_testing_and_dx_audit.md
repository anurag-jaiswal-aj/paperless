# 03 — Security, Testing, and DX Audit

- **Security:** Public endpoints (`/health`, `GET /api/forms/:id`, `POST /api/responses/:formId`) are rate-limited and validated; private routes require `protect`, `validateObjectId`, and `ownerId` checks; no static `/uploads` is exposed. `AIService.js:87-88` interpolates `formContext`/`audience` into prompts (protected by `protect` + `aiLimiter` + Zod output schemas).
- **Testing & DX Gaps:**
  1. `vitest.config.js:1-13` uses ESM `import` in a CommonJS package (`package.json` lacks `"type": "module"`).
  2. `vitest.config.js:8-11` uses `environmentMatchGlobs`, deprecated in Vitest v5 (`^5.0.3`).
  3. `.github/workflows` is absent (no automated CI for lint/build/test).
