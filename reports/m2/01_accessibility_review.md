# 01 — Accessibility Review (M2)

- `ToastContext.jsx`: Uses `aria-live="polite"` container, `role="alert"` for errors, `role="status"` for non-errors, and keyboard-accessible dismiss button (`aria-label="Dismiss notification"`).
- `ConfirmDialog.jsx`: Uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, Escape key dismissal, and focus restoration.
- `PublicForm.jsx`: Added `htmlFor` on question labels, `aria-hidden="true"` on required asterisk, and `aria-pressed` / `aria-label` on rating buttons.
