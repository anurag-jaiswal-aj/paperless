# M62.0 — Frontend UX Roadmap

- **State:** Add `workspaceSlice.js` (`workspaces[]`, `activeWorkspaceId`, `activeRole`) cleared on `logout` in `authSlice.js`.
- **Navigation (`Navbar.jsx`):** Monochrome Workspace Switcher dropdown + `/settings` link in authenticated app navbar.
- **Permission-Aware UI:** Gate `Dashboard.jsx`, `FormBuilder.jsx` (read-only mode for `viewer`), `Responses.jsx` (hide delete for `viewer`), and `WebhookManager.jsx` (`owner`/`admin` only).
- **Context-Switch Safety:** Warn before switching `activeWorkspaceId` if `FormBuilder` has unsaved changes; navigate to `/dashboard` on switch so URL and workspace context never diverge; handle mid-session `403` gracefully.
- **`/settings` Page:** Monochrome tabs for General, Members, Invitations, Account/Profile (password change, active sessions), and Danger Zone (`ConfirmDialog`).
