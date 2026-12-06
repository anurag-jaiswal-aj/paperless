# 08 — Next Milestone Proposal: M1 — Data Integrity & Core Form/Response Wiring

## 1. Objective
Fix silent data-integrity and contract-mismatch bugs at the frontend/backend boundary and wire existing response deletion.

## 2. Scope
1. **Filter pending commits:** Add `commitStatus: { $ne: 'pending' }` to `buildSafeResponseDataset` (`server/src/controllers/aiController.js:257`) and `getForms` (`server/src/controllers/formController.js:112-115`).
2. **Preserve public validation rules:** Include `validation` in `getForm`'s `sanitizedQuestions` (`server/src/controllers/formController.js:195-203`) so `PublicForm.jsx` can validate before submit.
3. **Wire response deletion:** Connect `Responses.jsx` to `DELETE /api/responses/:formId/:responseId` (`server/src/controllers/responseController.js:2161`).
4. **Cleanup:** Normalize `file` vs `file_upload` (`Responses.jsx:58-59`) and remove `[CustomSelect DEBUG]` `console.log` (`CustomSelect.jsx:71-72`).

## 3. Exclusions
- No monolith decomposition (M4), no toast/modal overhaul (M2), no test-runner split (M3), no production migration.

## 4. Verification & Acceptance Criteria
- Client Vitest (`11/11`+) and targeted server controller/AI tests pass.
- `npm run lint` passes with `0` errors.
- Pending responses never appear in `getForms` counts or AI datasets; public forms receive `validation` rules; users can delete responses from `Responses.jsx`.
