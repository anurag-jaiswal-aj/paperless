# 06. Backend Verification

- `formController.test.js`: 82/82 tests passed (including `M13` settings, OCC, unknown keys, `maxResponses = 0`, `opensAt >= closesAt`, `duplicateForm` settings, and `updateQuestion` 400 regression).
- `responseController.test.js`: 146/147 passed; `M13` test verified `FORM_NOT_YET_OPEN`, `FORM_SCHEDULE_CLOSED`, and `403` at `maxResponses = 1` (note: `errorHandler.js` omits `err.code` on thrown transaction errors, so `secondRes.body.code` was `undefined` while `secondRes.status` was `403`).
