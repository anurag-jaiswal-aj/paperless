# M8 — Recommended Next Milestone: M9 — Form Duplication / Cloning

- **Objective:** Allow form owners to duplicate an existing form (including its questions, validation rules, and remapped `visibilityRule.targetQuestionId` references) as a new `draft` form.
- **Backend Scope (`formController.js`, `formRoutes.js`):**
  - Add `POST /api/forms/:id/duplicate` (authenticated, owner-only, blocks `deleting`/`delete_failed` forms).
  - Clone `Form` (`title: "${form.title} (Copy)"`, `status: 'draft'`, `version: 0`) and all `Question`s in a transaction, remapping `visibilityRule.targetQuestionId` from old question IDs to new question IDs.
- **Frontend Scope (`Dashboard.jsx`):**
  - Add a **Duplicate** action button on each form card, calling `POST /api/forms/:id/duplicate` and updating the dashboard list / navigating or showing toast feedback.
- **Out of Scope:** Public template gallery, cross-user form sharing, webhooks, response cloning.
- **Acceptance Criteria:** Owner can duplicate any non-deleting form; copied form starts as `draft` with `0` responses; all questions, `validation` rules, and `visibilityRule.targetQuestionId` links are preserved; non-owners receive `403`; regression tests, build, and lint pass.
