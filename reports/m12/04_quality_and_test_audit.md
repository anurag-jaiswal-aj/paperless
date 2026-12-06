# 04. Quality and Test Audit

- **Product Suites (Green):**
  - Frontend (`-c client/vitest.config.js`): **14/14 files, 153/153 tests passed**.
  - Backend product/controller suites (`searchQuery`, `responseController`, `dateRange`, `regexSafety`, `aiController`, `AIService`): **100% passing**.
- **Root `npm test` & DX Issues:**
  - Root `vitest.config.js` uses removed `environmentMatchGlobs` (Vitest v5 ignores it), causing 3 client files without `@vitest-environment jsdom` docblocks to fail in `node`.
  - 14 legacy infra/quiescence/MinIO backend suites fail in `npm test` due to state-machine drift (`RECOVERY_REQUIRED` vs `NORMAL`/`QUIESCED`) and standalone vs replica-set assumptions.
  - No `.github/workflows/` CI automation; `npm run format:check` fails on 109 files.
- **Untested Interactive Flows:**
  - `Responses.jsx` delete-response flow (which hid the `/api` prefix bug), `Dashboard.jsx` Create Form modal, `downloadResponseFile` `?inline=1` allowlist, and `PublicForm.jsx` closed/draft states.
