# M62.0 — Security and Risk Register

## Non-Negotiable Security Invariants
1. **Cross-Workspace Isolation:** All authenticated queries scope by `workspaceId` resolved from verified `WorkspaceMembership`; non-members receive uniform `404` on draft/closed forms.
2. **Immediate Membership Revocation:** `WorkspaceMembership` is resolved dynamically per-request from MongoDB, never cached in long-lived JWT claims.
3. **Public Form Isolation:** Public `GET /api/forms/:id` and `POST /api/responses/:formId` strip `ownerId`, `workspaceId`, `version`, `__v` and never leak member lists or webhook configs.
4. **Webhook Secret Protection:** `secretEncrypted` is never returned; plaintext `secret` is one-time on create/regenerate and restricted to `owner`/`admin`.
5. **Last-Owner Protection & Atomic Transfer:** A workspace always has >=1 `owner`; ownership transfer is atomic inside a MongoDB transaction.
6. **Existing SSRF & HMAC Defenses:** `ssrfGuard.js` and `webhookCrypto.js` remain intact.
