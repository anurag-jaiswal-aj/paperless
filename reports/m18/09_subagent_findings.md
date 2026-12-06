# 09 — Subagent Findings

- **Agent A (Product & Frontend UX):** Confirmed `PublicForm.jsx` missing `id`/`aria-invalid`/`aria-describedby` on `dropdown`/`date`/`file`, `file` size error writing to global `error`, `Dashboard.jsx` unguarded `copyShareLink`, `Responses.jsx` AI omitting `appliedSearch`, and `FormBuilder.jsx:1522` `text-black`.
- **Agent B (Backend & Reliability):** Verified M17–M17.2 closure and `/health/ready`; confirmed untracked `setImmediate` email dispatch and `maxResponses` + `Idempotency-Key` race.
- **Agent C (Security, Testing & DX):** Verified public endpoint guards, file security, and AI Zod schemas; confirmed root `vitest.config.js` ESM/`environmentMatchGlobs` issues and missing `.github/workflows` CI.
