# 04 — Backend Assessment (`server/src/`)

1. **Public `getForm` Strips `validation` (`formController.js:195-203`):** `sanitizedQuestions` omits `question.validation`, preventing client-side validation before `submitResponse`.
2. **Unfiltered `commitStatus` (`aiController.js:257`, `formController.js:112-115`):** `buildSafeResponseDataset` and `getForms` count `Response` docs without excluding `commitStatus: 'pending'`.
3. **Unwired Backend Feature:** `DELETE /api/responses/:formId/:responseId` (`responseController.js:2161`) is implemented but not called by `client/src/`.
4. **Rate Limiter Consistency (`authRoutes.js:18-28`):** `authLimiter` / `passwordLimiter` omit `standardHeaders`/`legacyHeaders` and `ipKeyGenerator` used in other routes.
5. **Monolithic Controllers:** `formController.js` (~2,987 LOC) and `responseController.js` (~2,300+ LOC).
