# M62.1 — Authorization Matrix

Implemented in `server/src/services/workspaceAuthService.js`:
- `owner`: All `WORKSPACE_ACTIONS`.
- `admin`: All except `TRANSFER_OWNERSHIP` and `DELETE_WORKSPACE`.
- `editor`: `VIEW_RESOURCES`, `CREATE_FORM`, `EDIT_FORM`, `PUBLISH_FORM`, `VIEW_RESPONSES`.
- `viewer`: `VIEW_RESOURCES`, `VIEW_RESPONSES`.
- Public routes (`/form/:id`, `GET /api/forms/:id`, `POST /api/responses/:formId`) remain unauthenticated and strip `ownerId`/`workspaceId`.
