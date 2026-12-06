# M25 Duplicate-Action Guards

- **`Dashboard.jsx` (`handleCreateForm`):** Added `creatingForm` state + `creatingFormRef` synchronous guard with `try/finally`, `toast.success('Form created')`, and `disabled={creatingForm}` + `'Creating...'` on submit/cancel buttons.
- **`FormBuilder.jsx` (`handleAddQuestion`):** Added `addingQuestion` state + `addingQuestionRef` synchronous guard with `try/finally`, and `type="button"` + `disabled={addingQuestion}` on the Add Question button.
- **`Responses.jsx` (`handleExport`):** Added `exporting` state + `exportingRef` synchronous guard with `try/finally`, `disabled={exporting}`, and `'Exporting...'` on Export JSON / Export CSV buttons.
