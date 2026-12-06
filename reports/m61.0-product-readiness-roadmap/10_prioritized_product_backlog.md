# M61.0 — Prioritized Product Backlog

| ID | Item | Priority | Effort | Current State | Target Milestone |
|---|---|---|---|---|---|
| **P1-01** | **Custom Branding & Themes per Form** (additive Form `theme` schema, Zod validation, `FormBuilder.jsx` theme editor, safe CSS-token rendering in `PublicForm.jsx`) | **P1** | Medium | Not implemented (in `README.md` planned scope) | **M61.1** |
| **P1-02** | **Webhook Integrations — Core & Security** (Webhook config schema, SSRF-safe dispatcher, HMAC-SHA256 signing, durable async delivery + bounded retries) | **P1** | Medium | Not implemented (in `README.md` planned scope) | **M61.2** |
| **P1-03** | **Webhook Management UI & Delivery Logs** (Webhook settings UI, test-ping action, delivery status/retry visibility) | **P1** | Small–Medium | Not implemented | **M61.3** |
| **P1-04** | **Critical Crash & Accessibility/UX Fixes** (`TD-C1` `authSlice.js` `JSON.parse` guard, `Navbar.jsx` dead `Documentation` span & mobile menu, `Loader.jsx` `role="status"`, `Responses.jsx` focus rings & error surfacing, `Dashboard.jsx` Share icon/ARIA) | **P1** | Small | Known gaps | **M61.1** (bundled with frontend polish) |
| **P2-01** | **Account & Profile Settings** (`/settings` route, update name/password, active sessions, account deletion) | **P2** | Medium | Not implemented | **M61.4 / Post-M61** |
| **P2-02** | **CI Hardening** (expand `dependency-audit.yml` to `client/`, `server/`, `backup/`; add `Home.jsx` & `Register.jsx` render tests) | **P2** | Small | Partial CI | **M61.4** |
| **P2-03** | **Incremental Architecture Modularization** (`TD-S2` login protection singleton extraction, `TD-S5` upload middleware extraction, `TD-I1` Compose override alignment) | **P2** | Medium | Technical debt | **M61.4 / M62** |
| **P3-01** | **Multi-User Collaboration on Draft Forms** (RBAC/collaborator schema, cross-cutting authz refactor, concurrent editing) | **P3** | Large | Not implemented (high authz risk) | **M62** |
