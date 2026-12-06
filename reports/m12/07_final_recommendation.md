# 07. Final Recommendation

## Verdict: ACCEPTED

### Recommended Next Milestone: **M13 — Form Settings, Lifecycle Controls & Share/Preview Workflow**

#### Scope
1. **Backend (`Form.js`, `formController.js`, `responseController.js`):**
   - Add bounded `settings` subdocument to `Form`: `confirmationTitle`, `confirmationMessage`, `maxResponses` (nullable positive integer), `opensAt` / `closesAt` (nullable UTC dates), `closedMessage`, and `notifyOnSubmission` (boolean, default `true`).
   - Enforce `maxResponses` and `opensAt`/`closesAt` in `submitResponse`, and respect `notifyOnSubmission` before dispatching owner email.
   - Return `settings` in `getForm` (public-safe fields for `PublicForm`) and preserve `settings` in `duplicateForm`.
2. **Frontend (`FormBuilder.jsx`, `PublicForm.jsx`, `Dashboard.jsx`, `Responses.jsx`):**
   - Add a **Form Settings** panel in `FormBuilder.jsx` and a top action bar (`Back`, `Preview`, `Copy Link`, `Responses`).
   - Render custom confirmation title/message and custom closed/scheduled state in `PublicForm.jsx`, plus an owner-only `"Draft Preview"` banner when viewing unpublished forms.
   - Fix `Responses.jsx:949` (`api.delete('/api/responses/${id}/${targetId}')`) and add regression test coverage.

#### Explicit Exclusions
- Webhooks / external HTTP delivery (deferred).
- Bulk response delete / table view / `analytics.timeline` UI (deferred to M14).
- Form templates gallery (deferred).
- Root `vitest.config.js` / legacy quiescence suite overhaul (separate DX pass).

#### Acceptance Criteria & Verification
- `npx vitest run -c client/vitest.config.js client/src/` passes.
- `npx vitest run server/src/controllers/formController.test.js server/src/controllers/responseController.test.js` passes.
- `npm run lint` (0 errors) and `npm run build:client` pass.
