# M9 — API and Transaction Design

- Endpoint: `POST /api/forms/:id/duplicate` (`protect`, `validateObjectId('id')`, `formCreationLimiter`, `withMutationScope`).
- Returns `201 { success: true, data: { form, questions } }`, `403` for non-owners, `404` for missing forms, `409` for `deleting`/`delete_failed` forms.
- Wrapped in `withRequiredTransaction` so `Form.create` and `Question.insertMany` commit or roll back atomically.
