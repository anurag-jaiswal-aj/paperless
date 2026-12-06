# M25 Modal Accessibility & Labels

- **`Dashboard.jsx` (Create Form Modal):** Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby="create-form-modal-title"`, Escape-key close (guarded by `!creatingFormRef.current`), backdrop click close, focus entry (`titleInputRef`), focus return (`createModalTriggerRef`), and `flex-wrap gap-4` on the header.
- **`FormBuilder.jsx` (AI, Improve, Consultant Modals):** Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape-key close (guarded by `!aiLoadingRef.current`), backdrop click close, focus entry, focus return (`lastFocusedBeforeModalRef`), and `setShowConsultantModal(false)` in `handleConsultant` `catch`.
- **`FormBuilder.jsx` (Labels):** Added `aria-label` to form title, form description, question label inputs, and icon-only question/option delete buttons.
