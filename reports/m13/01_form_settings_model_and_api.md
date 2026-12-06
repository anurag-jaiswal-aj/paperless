# 01. Form Settings Model and API

- **Model (`server/src/models/form.js`):** Added backward-compatible `settings` subdocument (`confirmationTitle`, `confirmationMessage`, `maxResponses`, `opensAt`, `closesAt`, `closedMessage`, `notifyOnSubmission`).
- **Policy on `maxResponses = 0`:** Rejected with HTTP 400 (`maxResponses must be a positive integer (at least 1) or null for unlimited`); `status: 'closed'` is used to close a form.
- **API (`PUT /api/forms/:id/settings`):** Owner-only, `validateObjectId`, `formMutationLimiter`, `withMutationScope`, partial updates with unknown-key rejection, `opensAt < closesAt` validation, and OCC `version` check.
