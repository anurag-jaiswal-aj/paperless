# M62.0 — Proposed M62 Roadmap

| Milestone | Scope | Dependencies |
|---|---|---|
| **M62.0** | Strategic & Architectural Audit (this milestone) | M61.4 Complete |
| **M62.1** | **Collaboration Foundation:** `Workspace` & `WorkspaceMembership` models, personal default workspaces, additive `workspaceId` on `Form`/`Webhook`, versioned migration, centralized `authorizeWorkspaceAction` middleware, isolation tests | M62.0 |
| **M62.2** | **Membership, Invitations & Authorization:** `WorkspaceInvitation` lifecycle, 4-tier role matrix (`owner/admin/editor/viewer`), atomic ownership transfer, last-owner protection, role-matrix tests | M62.1 |
| **M62.3** | **Frontend Workspace Experience & Account Settings:** `workspaceSlice.js`, Navbar Workspace Switcher, `/settings` (Workspace + Account/Profile + Active Sessions), permission-aware `Dashboard`/`FormBuilder`/`Responses`/`WebhookManager` | M62.2 |
| **M62.4** | **Shared Forms, Team Webhooks & Release Hardening:** Team webhook permissions, mid-session `403` handling, context-switch autosave guard, CI lint/format/CWD cleanup, full E2E & release review | M62.3 |
