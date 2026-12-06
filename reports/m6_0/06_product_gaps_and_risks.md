# 06 — Product Gaps and Risks (M6.0)

1. **Confirmed Gap:** `question.validation` (`min`, `max`, `minLength`, `maxLength`, `pattern`) cannot be configured in `FormBuilder.jsx` and is not enforced server-side in `submitResponse`.
2. **Missing Feature:** `Responses.jsx` lacks a date-range filter UI despite backend `startDate`/`endDate` support.
3. **DX Gap:** `npm test` mixes unit, `MongoMemoryReplSet`, and MinIO E2E tests into one 4.5-min run.
