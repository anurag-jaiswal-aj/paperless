# M9 Implementation Audit

## 1. Overview & Context

Milestone M9 introduced Form Duplication (`POST /api/forms/:id/duplicate`), enabling users to clone existing forms from the Dashboard along with questions, validation constraints, and conditional visibility logic into a new independent draft.

Milestone M9.1 conducts an independent verification of:
1. Transaction topology (MongoDB replica set vs standalone mock).
2. Atomic rollback under failure conditions.
3. Question reference integrity (including internal vs external/dangling `targetQuestionId` remapping).
4. Route authorization and lifecycle state checks (preventing duplication during deletion).
5. Frontend dashboard integration and per-card UI responsiveness.

## 2. Source Code Inspection Summary

- **Controller (`server/src/controllers/formController.js`)**:
  - Implements `duplicateForm` wrapped in `withRequiredTransaction` with `{ partitionKey: req.params.id }`.
  - Performs pre-flight checks: form existence check (404), ownership verification (`sourceForm.ownerId.toString() !== req.user.id` -> 403), and deletion lifecycle state validation (`status === 'deleting' || status === 'delete_failed'` -> 409).
  - Preserves questions order and validation rules (`JSON.parse(JSON.stringify(q.validation))`).
  - Pre-allocates new `ObjectId`s in an `idMap` to remap `visibilityRule.targetQuestionId` accurately for questions within the form.
  - Clears dangling or external `targetQuestionId` references to `null` to avoid dangling or cross-form references.
  - Generates cloned title with ` (Copy)` suffix while truncating base title to respect the 200 character ceiling.
  - Sets initial cloned form status to `draft`, version to `0`, and sets `nextQuestionOrder` correctly.

- **Route Registration (`server/src/routes/formRoutes.js`)**:
  - Route: `POST /:id/duplicate`
  - Middleware: `protect`, `validateObjectId('id')`, `formCreationLimiter`, `withMutationScope(duplicateForm)`.
  - Conforms to existing security, rate limiting, and quiescence patterns.

- **Frontend Integration (`client/src/pages/Dashboard.jsx`)**:
  - Adds Duplicate button with `FiCopy` icon.
  - Displays localized per-card loading state (`duplicatingId === form._id`).
  - Emits error toast on failure and triggers list refresh (`fetchForms`) on success.
