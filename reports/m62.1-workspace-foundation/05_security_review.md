# M62.1 — Security Review

- **Tenant Isolation:** `authorizeWorkspaceAction` verifies active `WorkspaceMembership` in MongoDB per request.
- **Legacy Fallback:** `resolveWorkspaceForForm` falls back to `form.ownerId` only when `form.workspaceId` is absent.
- **Webhook Isolation:** `webhookController.js` enforces `WORKSPACE_ACTIONS.MANAGE_WEBHOOKS` via `resolveWorkspaceForForm`.
