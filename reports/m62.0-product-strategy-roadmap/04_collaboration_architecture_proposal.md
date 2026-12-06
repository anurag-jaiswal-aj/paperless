# M62.0 — Collaboration Architecture Proposal

## 1. Data Model
- **`Workspace`:** `name`, `isPersonal`, `personalOwnerId` (unique partial index where `isPersonal: true`), `createdBy`, `createdAt`, `updatedAt`.
- **`WorkspaceMembership`:** `workspaceId`, `userId`, `role` (`owner | admin | editor | viewer`), unique `{ workspaceId: 1, userId: 1 }`, lookup `{ userId: 1, workspaceId: 1 }`.
- **`WorkspaceInvitation`:** `workspaceId`, `email`, `role` (`admin | editor | viewer`), `tokenHash` (unique), `invitedBy`, `status` (`pending | accepted | revoked | expired`), `expiresAt`, `acceptedAt`.
- **Additive Fields:** `workspaceId` (`ObjectId` ref `Workspace`, `default: null`) on `Form` and `Webhook`, with `{ workspaceId: 1, createdAt: -1, _id: -1 }` on `Form` and `{ workspaceId: 1, formId: 1 }` on `Webhook`.

## 2. Role & Authorization Matrix
- `owner`: Full control (forms, responses, webhooks, members, billing, ownership transfer, delete workspace).
- `admin`: Forms, responses, webhooks, manage `editor`/`viewer` members (cannot demote/remove `owner`).
- `editor`: Create/edit/publish/delete forms, view/export responses (no webhook/member management).
- `viewer`: Read-only access to forms and responses.

## 3. Migration Strategy
- Versioned migration in `server/migrations/` (compatible with `INDEX_MANAGEMENT_MODE=managed` and `SCHEMA_COMPATIBILITY_MODE=enforce`):
  1. Create `Workspace`, `WorkspaceMembership`, `WorkspaceInvitation` collections & indexes.
  2. Idempotently provision one personal `Workspace` + `owner` `WorkspaceMembership` per existing `User`.
  3. Backfill `workspaceId` on existing `Form` and `Webhook` documents from `ownerId`.
  4. Preserve public `/form/:id` URLs and strip `workspaceId` from public `getForm` responses.
