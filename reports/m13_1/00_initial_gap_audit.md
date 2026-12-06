# 00. Initial Gap Audit

M13.1 audited the final M13 state and targeted 4 remaining gaps:
1. `FormBuilder.jsx` `datetime-local` load/save timezone mismatch.
2. `PublicForm.test.jsx` missing explicit `isAcceptingResponses === false` tests.
3. `responseController.js` `catch (uploadOrDbError)` error-code forwarding and `lockedForm.settings` usage.
4. Automated concurrent `maxResponses = 1` + idempotent retry test coverage.
