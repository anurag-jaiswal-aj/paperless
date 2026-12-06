# M61.0 — Proposed M61 Milestone Plan

## 1. M61 Release Target
**M61 Objective:** *Extensible & Brandable Data Collection* — Deliver **Custom Branding & Themes per Form** and **Webhook Integrations for Form Submissions** (both explicitly planned in `README.md`), alongside targeted frontend crash/accessibility fixes (`TD-C1`, `Navbar.jsx`, `Responses.jsx`, `Dashboard.jsx`) and CI hardening. **Multi-User Collaboration** is explicitly deferred to **M62** to avoid mixing high-risk cross-cutting RBAC/authz refactoring with M61 feature delivery.

## 2. Milestone Structure

| Milestone | Scope | Dependencies | Parallelization |
|---|---|---|---|
| **M61.1 — Custom Branding, Themes & Frontend Hardening** | Additive Form `theme` schema + Zod validation, `FormBuilder.jsx` theme editor, safe CSS-token rendering in `PublicForm.jsx`, `TD-C1` `authSlice.js` `JSON.parse` guard, `Navbar.jsx` & `Dashboard.jsx` / `Responses.jsx` UX/a11y fixes | None | **Parallel Track A** |
| **M61.2 — Webhook Core, SSRF Security & Durable Delivery** | Webhook config schema, SSRF-safe HTTP dispatcher (blocking private/link-local/metadata IPs), HMAC-SHA256 signing, durable async delivery with bounded retries | None | **Parallel Track B** |
| **M61.3 — Webhook Management UI & Delivery Logs** | Webhook configuration UI in `FormBuilder.jsx` / form settings, test-ping action, delivery log/retry visibility | M61.2 API contracts | Sequential after M61.2 |
| **M61.4 — M61 Verification, CI Hardening & Closeout** | SSRF/XSS/authz integration tests, `dependency-audit.yml` scope expansion, full `test:server` + `test:client` + `lint` + `build:client`, independent review | M61.1, M61.2, M61.3 | Final Gate |
