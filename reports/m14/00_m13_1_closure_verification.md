# 00. M13.1 Closure Verification

M13.1 outcomes were verified against the repository:
1. **Browser-local `datetime-local` conversion:** `toLocalDateTimeInputValue` and `fromLocalDateTimeInputValue` in `FormBuilder.jsx` pass round-trip unit tests (`FormBuilder.test.jsx`: 40/40).
2. **Public unavailable-state handling:** `PublicForm.test.jsx` (11/11) verifies `NOT_OPEN_YET`, `SCHEDULE_CLOSED`, and `MAX_RESPONSES_REACHED` without submit controls.
3. **Structured lifecycle error-code forwarding:** `responseController.js` `catch (uploadOrDbError)` forwards `FORM_MAX_RESPONSES_REACHED` (`403`).
4. **Concurrent `maxResponses = 1` & idempotent retry:** `responseController.test.js` (148/148) verifies `[201, 403]` under `Promise.all`, `committedCount === 1`, `activeSubmissions === 0`, and `200` on retry.
5. **Duplication & response deletion:** `formController.test.js` (82/82) verifies `duplicateForm` copies `settings` to a new `draft`; `Responses.test.jsx` (30/30) verifies `/api/responses/${id}/${targetId}`.
6. **Remaining M13.1 limitations:** Concurrent in-flight duplicate requests with the *same* `Idempotency-Key` at `committedCount === maxResponses - 1` can return `403` for the second in-flight request instead of `200` (post-commit retries return `200`).
