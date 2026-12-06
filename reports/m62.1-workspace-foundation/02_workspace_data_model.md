# M62.1 — Workspace Data Model

- **`Workspace` (`workspaces`):** `name`, `isPersonal`, `personalOwnerId` (unique partial index `{ isPersonal: true, personalOwnerId: { $type: 'objectId' } }`), `createdBy`, `createdAt`, `updatedAt`.
- **`WorkspaceMembership` (`workspacememberships`):** `workspaceId`, `userId`, `role` (`owner | admin | editor | viewer`), `status` (`active | invited | removed`), `joinedAt`, unique `{ workspaceId: 1, userId: 1 }`.
- **`Form` & `Webhook`:** Additive `workspaceId` (`ObjectId` ref `Workspace`, `default: null`) with `{ workspaceId: 1, createdAt: -1, _id: -1 }` on `Form` and `{ workspaceId: 1, formId: 1 }` on `Webhook`. `Response` and `WebhookDelivery` derive workspace via `formId`.
