# 03. Confirmation and Unavailable States

- `PublicForm.jsx` renders `form.settings.confirmationTitle` and `confirmationMessage` as safe text (with legacy defaults).
- When `form.isAcceptingResponses === false` (for non-owners), `PublicForm.jsx` renders the unavailable/closed state using `closedMessage` (or `'This form is not open yet.'` for `NOT_OPEN_YET`).
