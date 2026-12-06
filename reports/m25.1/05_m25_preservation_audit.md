# M25.1 M25 Preservation Audit

All M25 frontend changes remain intact and verified by `npm run test:client` (**14/14 files, 169/169 tests passed**):
- `Dashboard.jsx`: `creatingForm` + `creatingFormRef` guard, accessible Create Form modal, responsive header.
- `FormBuilder.jsx`: `addingQuestion` + `addingQuestionRef` guard, accessible AI modals, `showConsultantModal` error close, `aria-label`s.
- `Responses.jsx`: `exporting` + `exportingRef` guard, `URL.revokeObjectURL` lifecycle + unmount cleanup, responsive header.
- `PublicForm.jsx`: `sr-only` `(required)` on all required fields, `role="alert"` on top-level error banner.
