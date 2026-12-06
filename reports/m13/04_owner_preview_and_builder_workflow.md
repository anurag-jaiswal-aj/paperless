# 04. Owner Preview and Builder Workflow

- `FormBuilder.jsx` adds a top action bar (`Back to Dashboard`, `Preview`, `Copy Link`, `Responses`, `Settings`) and a **Form Settings** panel.
- `Preview` navigates to `/form/:id?preview=true`. Because `getForm` uses `optionalAuth` and only returns draft/closed forms to the authenticated owner, non-owners receive `404`.
- `PublicForm.jsx` renders a `Draft Preview` banner and disables submission when `form.status !== 'published'`.
