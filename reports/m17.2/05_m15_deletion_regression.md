# 05 — M15 Deletion Regression

- `responseController.test.js` (151/151) and `formController.test.js` (83/83) passed in the 4-suite integrated run, confirming individual deletion, bulk deletion (`POST /api/responses/:formId/bulk-delete`), `journal: false`, and `PENDING -> DISPATCHED -> CONFIRMED/AMBIGUOUS` remain intact.
