# 01 — Product Maturity Audit

## Verified Facts
- **Form Authoring (`FormBuilder.jsx`)**: 10 question types, drag-and-drop reordering, debounced autosave with 3-retry OCC, number/text/email validation, conditional visibility rules (`equals`, `not_equals`, `contains`), form settings (`confirmationTitle`, `confirmationMessage`, `maxResponses`, `opensAt`/`closesAt`, `closedMessage`, `notifyOnSubmission`), draft preview, share, and AI authoring tools.
- **Respondent Experience (`PublicForm.jsx`)**: Client-side validation, `Idempotency-Key` header, double-submit guard, `multipart/form-data` uploads, unavailable/closed/preview states, and custom confirmation screen.
- **Response Management (`Responses.jsx`)**: Date-range & keyword search, JSON/CSV exports, KPI cards, timeline chart, per-question charts, Card/Table views, multi-select & bulk delete, individual delete, file download & preview modal.
- **AI Features (`Responses.jsx`)**: On-demand summary, themes, and categorization with sequence-ref stale protection.
- **Dashboard (`Dashboard.jsx`)**: Search, status filter, pagination, create, duplicate, share, and delete.

## Confirmed Defects
1. `PublicForm.jsx:367-382, 405-434`: `dropdown`, `date`, and `file` inputs omit `id`, `aria-invalid`, and `aria-describedby`.
2. `PublicForm.jsx:424-428`: `file` `onChange` writes 5MB size errors to global `error` instead of `fieldErrors[questionId]`.
3. `Responses.jsx:373-374, 393-394, 413-414`: AI endpoints only pass `buildDateQuery(appliedRange)` and omit `appliedSearch`.
4. `Dashboard.jsx:152-156`: `copyShareLink` does not warn/guard when form status is `draft` or `closed`.
5. `FormBuilder.jsx:1522`: `visibilityRule` value input has hardcoded `text-black`, hurting dark-mode legibility.
