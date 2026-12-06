# 03 — OCC & Autosave Safety Review (M2.1)

Agent B verified that `toast.error()` is non-blocking and sits in non-409 `catch` branches after OCC retry handling, and that `questionPendingTimersRef` / `questionPendingUpdatesRef` / `deletedQuestionsRef` cleanup in `confirmDeleteQuestion` only executes after `<ConfirmDialog />` confirmation.
